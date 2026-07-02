import com.sun.jdi.*;
import com.sun.jdi.connect.Connector;
import com.sun.jdi.connect.LaunchingConnector;
import com.sun.jdi.event.*;
import com.sun.jdi.request.*;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * TraceDriver: launches a target class in a suspended JVM via JDI, steps through
 * user code line by line, and emits one JSON object per line (NDJSON) to stdout:
 *
 *   {"t":"meta", ...}         once, at start
 *   {"t":"step", ...}         one per trace step
 *   {"t":"done", ...}         once, at end (includes target stdout, truncation flag)
 *   {"t":"driverError", ...}  only if the driver itself fails
 *
 * Usage: java TraceDriver <targetClasspath> <mainClass> [stepCap]
 */
public class TraceDriver {

    // ---- caps ----
    static final int MAX_STRING = 200;
    static final int MAX_ELEMENTS = 256;
    static final int MAX_HEAP_OBJECTS = 300;
    static final int MAX_DEPTH = 10;
    static final int MAX_INVOKES_PER_STEP = 50;
    static final int MAX_TARGET_OUTPUT = 64 * 1024;

    static final String[] EXCLUDES = {"java.*", "javax.*", "jdk.*", "sun.*", "com.sun.*"};
    static final Set<String> BOXED = Set.of(
            "java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte",
            "java.lang.Double", "java.lang.Float", "java.lang.Boolean", "java.lang.Character");

    static VirtualMachine vm;
    static PrintWriter out;
    static int stepCap = 10000;
    static int stepCount = 0;
    static boolean truncated = false;

    static final List<EventRequest> ourRequests = new ArrayList<>();
    static StepRequest stepRequest = null;

    // shadow stack: stable frame ids for user frames, index 0 = bottom
    static final List<Integer> shadowIds = new ArrayList<>();
    static int nextFrameId = 1;

    // previous step state, for computing the "changed" set
    static Map<Long, String> prevHeap = new HashMap<>();
    static Map<String, String> prevVars = new HashMap<>();

    static final Set<Long> gcDisabled = new HashSet<>();

    // target program output (read by gobbler threads)
    static final StringBuilder targetOutput = new StringBuilder();
    static final Object outputLock = new Object();

    public static void main(String[] argv) {
        out = new PrintWriter(new OutputStreamWriter(System.out, StandardCharsets.UTF_8), true);
        try {
            run(argv);
        } catch (Throwable t) {
            StringBuilder sb = new StringBuilder();
            sb.append(t.getClass().getSimpleName());
            if (t.getMessage() != null) sb.append(": ").append(t.getMessage());
            emit("{\"t\":\"driverError\",\"message\":" + Json.str(sb.toString()) + "}");
            t.printStackTrace();
            System.exit(1);
        }
    }

    static void run(String[] argv) throws Exception {
        String classpath = argv[0];
        String mainClass = argv[1];
        if (argv.length > 2) stepCap = Integer.parseInt(argv[2]);

        vm = launch(classpath, mainClass);
        Process proc = vm.process();
        gobble(proc.getInputStream());
        gobble(proc.getErrorStream());

        emit("{\"t\":\"meta\",\"mainClass\":" + Json.str(mainClass) + ",\"stepCap\":" + stepCap + "}");

        EventQueue queue = vm.eventQueue();
        boolean running = true;
        while (running) {
            EventSet set;
            try {
                set = queue.remove();
            } catch (VMDisconnectedException e) {
                break;
            }
            boolean snapshotTaken = false;
            boolean resume = true;
            for (Event ev : set) {
                if (ev instanceof VMStartEvent start) {
                    installRequests(start.thread());
                } else if (ev instanceof VMDeathEvent || ev instanceof VMDisconnectEvent) {
                    running = false;
                    resume = false;
                } else if (ev instanceof LocatableEvent le && !snapshotTaken) {
                    snapshotTaken = true;
                    ensureStepRequest(le.thread());
                    String kind = classify(set);
                    Value ret = null;
                    ObjectReference exc = null;
                    for (Event e2 : set) {
                        if (e2 instanceof MethodExitEvent mx) ret = mx.returnValue();
                        if (e2 instanceof ExceptionEvent xe) exc = xe.exception();
                    }
                    try {
                        snapshot(le.thread(), kind, le.location(), ret, exc);
                    } catch (IncompatibleThreadStateException | AbsentInformationException e) {
                        // skip this step rather than kill the trace
                    }
                    if (stepCount >= stepCap) {
                        truncated = true;
                        running = false;
                        resume = false;
                        try { vm.exit(0); } catch (VMDisconnectedException ignored) {}
                    }
                }
            }
            if (resume) {
                try { set.resume(); } catch (VMDisconnectedException e) { break; }
            }
        }

        Integer exitCode = null;
        try {
            proc.waitFor();
            exitCode = proc.exitValue();
        } catch (Exception ignored) {}
        String output;
        synchronized (outputLock) { output = targetOutput.toString(); }
        emit("{\"t\":\"done\",\"truncated\":" + truncated + ",\"steps\":" + stepCount
                + ",\"stdout\":" + Json.str(output)
                + ",\"exitCode\":" + (exitCode == null ? "null" : exitCode) + "}");
    }

    // ---------------------------------------------------------------- launch

    static VirtualMachine launch(String classpath, String mainClass) throws Exception {
        LaunchingConnector conn = Bootstrap.virtualMachineManager().defaultConnector();
        Map<String, Connector.Argument> args = conn.defaultArguments();
        args.get("main").setValue(mainClass);
        args.get("options").setValue("-Xmx128m -classpath \"" + classpath + "\"");
        return conn.launch(args);
    }

    static void gobble(InputStream in) {
        Thread t = new Thread(() -> {
            try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                char[] buf = new char[4096];
                int n;
                while ((n = r.read(buf)) != -1) {
                    synchronized (outputLock) {
                        if (targetOutput.length() < MAX_TARGET_OUTPUT) targetOutput.append(buf, 0, n);
                    }
                }
            } catch (Exception ignored) {}
        });
        t.setDaemon(true);
        t.start();
    }

    // ------------------------------------------------------------- requests

    static void installRequests(ThreadReference mainThread) {
        EventRequestManager erm = vm.eventRequestManager();

        MethodEntryRequest entry = erm.createMethodEntryRequest();
        for (String p : EXCLUDES) entry.addClassExclusionFilter(p);
        entry.addThreadFilter(mainThread);
        entry.setSuspendPolicy(EventRequest.SUSPEND_ALL);
        entry.enable();
        ourRequests.add(entry);

        MethodExitRequest exit = erm.createMethodExitRequest();
        for (String p : EXCLUDES) exit.addClassExclusionFilter(p);
        exit.addThreadFilter(mainThread);
        exit.setSuspendPolicy(EventRequest.SUSPEND_ALL);
        exit.enable();
        ourRequests.add(exit);

        ExceptionRequest exc = erm.createExceptionRequest(null, false, true); // uncaught only
        exc.addThreadFilter(mainThread);
        exc.setSuspendPolicy(EventRequest.SUSPEND_ALL);
        exc.enable();
        ourRequests.add(exc);
    }

    static void ensureStepRequest(ThreadReference thread) {
        if (stepRequest != null) return;
        EventRequestManager erm = vm.eventRequestManager();
        stepRequest = erm.createStepRequest(thread, StepRequest.STEP_LINE, StepRequest.STEP_INTO);
        for (String p : EXCLUDES) stepRequest.addClassExclusionFilter(p);
        stepRequest.setSuspendPolicy(EventRequest.SUSPEND_ALL);
        stepRequest.enable();
        ourRequests.add(stepRequest);
    }

    static void disableRequests() {
        for (EventRequest r : ourRequests) {
            try { r.disable(); } catch (Exception ignored) {}
        }
    }

    static void enableRequests() {
        for (EventRequest r : ourRequests) {
            try { r.enable(); } catch (Exception ignored) {}
        }
    }

    static String classify(EventSet set) {
        boolean exit = false, entry = false;
        for (Event e : set) {
            if (e instanceof ExceptionEvent) return "exception";
            if (e instanceof MethodExitEvent) exit = true;
            if (e instanceof MethodEntryEvent) entry = true;
        }
        if (exit) return "return";
        if (entry) return "call";
        return "line";
    }

    static boolean excluded(String cls) {
        return cls.startsWith("java.") || cls.startsWith("javax.") || cls.startsWith("jdk.")
                || cls.startsWith("sun.") || cls.startsWith("com.sun.");
    }

    // ------------------------------------------------------------- snapshot

    static class FrameInfo {
        int id;
        String function;
        String className;
        int line;
        LinkedHashMap<String, String> locals = new LinkedHashMap<>(); // name -> value json
        String thisJson;
    }

    /** Per-step serialization context. */
    static class Ctx {
        LinkedHashMap<Long, String> heap = new LinkedHashMap<>(); // id -> heap object json
        Set<Long> inProgress = new HashSet<>();
        ArrayDeque<Object[]> pendingInvokes = new ArrayDeque<>(); // {ObjectReference, Integer depth, String kind}
        int invokes = 0;
        boolean heapOverflow = false;
    }

    static void snapshot(ThreadReference thread, String kind, Location loc, Value returnValue,
                         ObjectReference exception) throws IncompatibleThreadStateException, AbsentInformationException {
        Ctx ctx = new Ctx();

        // ---- phase 1: read frames (no method invocations allowed here) ----
        List<StackFrame> frames = thread.frames();
        List<FrameInfo> userFrames = new ArrayList<>();
        for (int i = frames.size() - 1; i >= 0; i--) { // bottom -> top
            StackFrame f = frames.get(i);
            Location l = f.location();
            String cls = l.declaringType().name();
            if (excluded(cls)) continue;
            FrameInfo fi = new FrameInfo();
            fi.function = l.method().name();
            fi.className = simpleName(cls);
            fi.line = l.lineNumber();
            try {
                List<LocalVariable> vars = f.visibleVariables();
                Map<LocalVariable, Value> vals = f.getValues(vars);
                for (LocalVariable v : vars) {
                    fi.locals.put(v.name(), serializeValue(ctx, vals.get(v), 1));
                }
            } catch (AbsentInformationException ignored) {
                // compiled without -g, or synthetic frame: show no locals
            }
            ObjectReference self = f.thisObject();
            if (self != null) fi.thisJson = serializeValue(ctx, self, 1);
            userFrames.add(fi);
        }
        if (userFrames.isEmpty()) return; // nothing user-visible; skip

        String retJson = null;
        if (returnValue != null && !(returnValue instanceof VoidValue)) {
            retJson = serializeValue(ctx, returnValue, 1);
        }
        String excJson = null;
        if (exception != null) {
            excJson = "{\"class\":" + Json.str(simpleName(exception.referenceType().name()))
                    + ",\"message\":" + Json.str(throwableMessage(exception)) + "}";
        }

        // ---- phase 2: extract collection contents via method invocation ----
        // (invokeMethod resumes the thread and invalidates StackFrames, so this
        // must run only after all frame reads above are complete)
        processPendingInvokes(ctx, thread);

        // ---- frame ids from the shadow stack ----
        resyncShadow(userFrames.size(), kind.equals("call"));
        for (int i = 0; i < userFrames.size(); i++) userFrames.get(i).id = shadowIds.get(i);

        // ---- line to highlight: event location, or top user frame for library-thrown exceptions ----
        int line = loc.lineNumber();
        if (excluded(loc.declaringType().name()) || line < 0) {
            line = userFrames.get(userFrames.size() - 1).line;
        }

        // ---- changed set vs previous step ----
        Map<String, String> vars = new LinkedHashMap<>();
        for (FrameInfo fi : userFrames) {
            for (Map.Entry<String, String> e : fi.locals.entrySet()) vars.put(fi.id + "." + e.getKey(), e.getValue());
            if (fi.thisJson != null) vars.put(fi.id + ".this", fi.thisJson);
        }
        List<String> changedVars = new ArrayList<>();
        for (Map.Entry<String, String> e : vars.entrySet()) {
            if (!e.getValue().equals(prevVars.get(e.getKey()))) changedVars.add(e.getKey());
        }
        List<Long> changedHeap = new ArrayList<>();
        for (Map.Entry<Long, String> e : ctx.heap.entrySet()) {
            if (!e.getValue().equals(prevHeap.get(e.getKey()))) changedHeap.add(e.getKey());
        }
        prevVars = vars;
        prevHeap = ctx.heap;

        // ---- emit ----
        StringBuilder sb = new StringBuilder(1024);
        sb.append("{\"t\":\"step\",\"step\":").append(stepCount)
          .append(",\"event\":").append(Json.str(kind))
          .append(",\"line\":").append(line)
          .append(",\"function\":").append(Json.str(userFrames.get(userFrames.size() - 1).function))
          .append(",\"stack\":[");
        for (int i = 0; i < userFrames.size(); i++) {
            FrameInfo fi = userFrames.get(i);
            if (i > 0) sb.append(',');
            sb.append("{\"id\":").append(fi.id)
              .append(",\"function\":").append(Json.str(fi.function))
              .append(",\"class\":").append(Json.str(fi.className))
              .append(",\"line\":").append(fi.line)
              .append(",\"locals\":{");
            boolean first = true;
            for (Map.Entry<String, String> e : fi.locals.entrySet()) {
                if (!first) sb.append(',');
                first = false;
                sb.append(Json.str(e.getKey())).append(':').append(e.getValue());
            }
            sb.append('}');
            if (fi.thisJson != null) sb.append(",\"this\":").append(fi.thisJson);
            sb.append('}');
        }
        sb.append("],\"heap\":{");
        boolean first = true;
        for (Map.Entry<Long, String> e : ctx.heap.entrySet()) {
            if (!first) sb.append(',');
            first = false;
            sb.append('"').append(e.getKey()).append("\":").append(e.getValue());
        }
        sb.append("},\"changed\":{\"vars\":[");
        for (int i = 0; i < changedVars.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(Json.str(changedVars.get(i)));
        }
        sb.append("],\"heap\":[");
        for (int i = 0; i < changedHeap.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append('"').append(changedHeap.get(i)).append('"');
        }
        sb.append("]}");
        if (retJson != null) sb.append(",\"return\":").append(retJson);
        if (excJson != null) sb.append(",\"exception\":").append(excJson);
        if (ctx.heapOverflow) sb.append(",\"heapOverflow\":true");
        synchronized (outputLock) {
            sb.append(",\"stdoutLen\":").append(Math.min(targetOutput.length(), MAX_TARGET_OUTPUT));
        }
        sb.append('}');
        emit(sb.toString());
        stepCount++;
    }

    static String throwableMessage(ObjectReference exc) {
        try {
            Field f = exc.referenceType().fieldByName("detailMessage");
            if (f != null) {
                Value v = exc.getValue(f);
                if (v instanceof StringReference s) return s.value();
            }
        } catch (Exception ignored) {}
        return "";
    }

    static void resyncShadow(int userFrameCount, boolean isCall) {
        // A "call" landing at unchanged depth means the previous top frame was
        // replaced (e.g. `return helper();`): retire its id and mint a new one.
        if (isCall && shadowIds.size() == userFrameCount && userFrameCount > 0) {
            shadowIds.remove(shadowIds.size() - 1);
            shadowIds.add(nextFrameId++);
        }
        while (shadowIds.size() > userFrameCount) shadowIds.remove(shadowIds.size() - 1);
        while (shadowIds.size() < userFrameCount) shadowIds.add(nextFrameId++);
    }

    // -------------------------------------------------------- serialization

    /** Serialize a Value into the {"k":"prim"|"ref",...} encoding; heap objects register into ctx. */
    static String serializeValue(Ctx ctx, Value v, int depth) {
        if (v == null) return "{\"k\":\"prim\",\"v\":null}";
        if (v instanceof PrimitiveValue p) return prim(primLiteral(p));
        if (v instanceof VoidValue) return "{\"k\":\"prim\",\"v\":\"void\"}";
        if (v instanceof StringReference s) return prim(Json.str(truncate(s.value())));
        ObjectReference o = (ObjectReference) v;
        String typeName = o.referenceType().name();
        if (BOXED.contains(typeName)) {
            try {
                Field f = o.referenceType().fieldByName("value");
                Value inner = o.getValue(f);
                if (inner instanceof PrimitiveValue p) return prim(primLiteral(p));
            } catch (Exception ignored) {}
        }
        long id = o.uniqueID();
        registerHeapObject(ctx, o, depth);
        return "{\"k\":\"ref\",\"id\":" + id + "}";
    }

    static String prim(String literal) {
        return "{\"k\":\"prim\",\"v\":" + literal + "}";
    }

    static String primLiteral(PrimitiveValue p) {
        if (p instanceof BooleanValue b) return String.valueOf(b.value());
        if (p instanceof CharValue c) return Json.str(String.valueOf(c.value()));
        if (p instanceof DoubleValue d) return numLiteral(d.value());
        if (p instanceof FloatValue f) return numLiteral(f.value());
        if (p instanceof LongValue l) return String.valueOf(l.value());
        if (p instanceof IntegerValue i) return String.valueOf(i.value());
        if (p instanceof ShortValue s) return String.valueOf(s.value());
        if (p instanceof ByteValue b) return String.valueOf(b.value());
        return Json.str(p.toString());
    }

    static String numLiteral(double d) {
        if (Double.isNaN(d)) return "\"NaN\"";
        if (Double.isInfinite(d)) return d > 0 ? "\"Infinity\"" : "\"-Infinity\"";
        return String.valueOf(d);
    }

    static void registerHeapObject(Ctx ctx, ObjectReference o, int depth) {
        long id = o.uniqueID();
        if (ctx.heap.containsKey(id) || ctx.inProgress.contains(id)) return;

        if (gcDisabled.add(id)) {
            try { o.disableCollection(); } catch (Exception ignored) { gcDisabled.remove(id); }
        }

        String cls = simpleName(o.referenceType().name());
        if (ctx.heap.size() + ctx.inProgress.size() >= MAX_HEAP_OBJECTS) {
            ctx.heapOverflow = true;
            ctx.heap.put(id, opaque(cls, "heap object limit reached"));
            return;
        }
        if (depth > MAX_DEPTH) {
            ctx.heap.put(id, opaque(cls, "max depth reached"));
            return;
        }

        ctx.inProgress.add(id);
        try {
            if (o instanceof ArrayReference arr) {
                ctx.heap.put(id, serializeArray(ctx, arr, depth));
            } else if (typeIs(o, "java.lang.StringBuilder") || typeIs(o, "java.lang.StringBuffer")) {
                ctx.pendingInvokes.add(new Object[]{o, depth, "string"});
                // placeholder replaced during the invoke phase
                ctx.heap.put(id, opaque(cls, "pending"));
            } else if (typeImplements(o, "java.util.Map")) {
                ctx.pendingInvokes.add(new Object[]{o, depth, "map"});
                ctx.heap.put(id, opaque(cls, "pending"));
            } else if (typeImplements(o, "java.util.Collection")) {
                ctx.pendingInvokes.add(new Object[]{o, depth, "collection"});
                ctx.heap.put(id, opaque(cls, "pending"));
            } else {
                ctx.heap.put(id, serializeObjectFields(ctx, o, depth));
            }
        } catch (ObjectCollectedException e) {
            ctx.heap.put(id, opaque(cls, "collected"));
        } finally {
            ctx.inProgress.remove(id);
        }
    }

    static String serializeArray(Ctx ctx, ArrayReference arr, int depth) {
        int len = arr.length();
        int shown = Math.min(len, MAX_ELEMENTS);
        StringBuilder sb = new StringBuilder();
        sb.append("{\"type\":\"array\",\"class\":").append(Json.str(simpleName(arr.referenceType().name())))
          .append(",\"length\":").append(len).append(",\"items\":[");
        List<Value> values = shown > 0 ? arr.getValues(0, shown) : Collections.emptyList();
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(serializeValue(ctx, values.get(i), depth + 1));
        }
        sb.append(']');
        if (shown < len) sb.append(",\"truncated\":true");
        sb.append('}');
        return sb.toString();
    }

    static String serializeObjectFields(Ctx ctx, ObjectReference o, int depth) {
        StringBuilder sb = new StringBuilder();
        sb.append("{\"type\":\"object\",\"class\":").append(Json.str(simpleName(o.referenceType().name())))
          .append(",\"fields\":{");
        boolean first = true;
        try {
            List<Field> fields = new ArrayList<>();
            for (Field f : o.referenceType().allFields()) {
                if (!f.isStatic() && !f.isSynthetic()) fields.add(f);
            }
            Map<Field, Value> vals = o.getValues(fields);
            for (Field f : fields) {
                if (!first) sb.append(',');
                first = false;
                sb.append(Json.str(f.name())).append(':').append(serializeValue(ctx, vals.get(f), depth + 1));
            }
        } catch (Exception e) {
            return opaque(simpleName(o.referenceType().name()), "unreadable fields");
        }
        sb.append("}}");
        return sb.toString();
    }

    static String opaque(String cls, String note) {
        return "{\"type\":\"opaque\",\"class\":" + Json.str(cls) + ",\"note\":" + Json.str(note) + "}";
    }

    // ---------------------------------------------- collection extraction

    static void processPendingInvokes(Ctx ctx, ThreadReference thread) {
        if (ctx.pendingInvokes.isEmpty()) return;
        disableRequests();
        try {
            while (!ctx.pendingInvokes.isEmpty()) {
                Object[] job = ctx.pendingInvokes.poll();
                ObjectReference o = (ObjectReference) job[0];
                int depth = (Integer) job[1];
                String jobKind = (String) job[2];
                long id = o.uniqueID();
                String cls = simpleName(o.referenceType().name());
                if (ctx.invokes >= MAX_INVOKES_PER_STEP) {
                    ctx.heap.put(id, opaque(cls, "invoke budget exhausted"));
                    continue;
                }
                try {
                    switch (jobKind) {
                        case "string" -> {
                            Value s = invoke(ctx, thread, o, "toString", "()Ljava/lang/String;");
                            String v = (s instanceof StringReference sr) ? truncate(sr.value()) : "";
                            ctx.heap.put(id, "{\"type\":\"string\",\"class\":" + Json.str(cls)
                                    + ",\"value\":" + Json.str(v) + "}");
                        }
                        case "collection" -> ctx.heap.put(id, extractCollection(ctx, thread, o, cls, depth));
                        case "map" -> ctx.heap.put(id, extractMap(ctx, thread, o, cls, depth));
                    }
                } catch (Exception e) {
                    ctx.heap.put(id, opaque(cls, "extract failed: " + e.getClass().getSimpleName()));
                }
            }
        } finally {
            enableRequests();
        }
    }

    static String extractCollection(Ctx ctx, ThreadReference thread, ObjectReference o, String cls, int depth)
            throws Exception {
        ArrayReference arr = (ArrayReference) invoke(ctx, thread, o, "toArray", "()[Ljava/lang/Object;");
        int len = arr == null ? 0 : arr.length();
        int shown = Math.min(len, MAX_ELEMENTS);
        StringBuilder sb = new StringBuilder();
        sb.append("{\"type\":\"collection\",\"class\":").append(Json.str(cls))
          .append(",\"size\":").append(len).append(",\"elements\":[");
        List<Value> values = shown > 0 ? arr.getValues(0, shown) : Collections.emptyList();
        for (int i = 0; i < values.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(serializeValue(ctx, values.get(i), depth + 1));
        }
        sb.append(']');
        if (shown < len) sb.append(",\"truncated\":true");
        sb.append('}');
        return sb.toString();
    }

    static String extractMap(Ctx ctx, ThreadReference thread, ObjectReference o, String cls, int depth)
            throws Exception {
        ObjectReference entrySet = (ObjectReference) invoke(ctx, thread, o, "entrySet", "()Ljava/util/Set;");
        ArrayReference arr = (ArrayReference) invoke(ctx, thread, entrySet, "toArray", "()[Ljava/lang/Object;");
        int len = arr == null ? 0 : arr.length();
        int shown = Math.min(len, MAX_ELEMENTS);
        StringBuilder sb = new StringBuilder();
        sb.append("{\"type\":\"map\",\"class\":").append(Json.str(cls))
          .append(",\"size\":").append(len).append(",\"entries\":[");
        List<Value> entries = shown > 0 ? arr.getValues(0, shown) : Collections.emptyList();
        for (int i = 0; i < entries.size(); i++) {
            if (i > 0) sb.append(',');
            ObjectReference entry = (ObjectReference) entries.get(i);
            Value k = entryPart(ctx, thread, entry, "key", "getKey");
            Value v = entryPart(ctx, thread, entry, "value", "getValue");
            sb.append('[').append(serializeValue(ctx, k, depth + 1)).append(',')
              .append(serializeValue(ctx, v, depth + 1)).append(']');
        }
        sb.append(']');
        if (shown < len) sb.append(",\"truncated\":true");
        sb.append('}');
        return sb.toString();
    }

    /** Read a Map.Entry part via direct field access (HashMap.Node/TreeMap.Entry), invoking the getter only as a fallback. */
    static Value entryPart(Ctx ctx, ThreadReference thread, ObjectReference entry, String fieldName, String getter)
            throws Exception {
        try {
            Field f = entry.referenceType().fieldByName(fieldName);
            if (f != null && !f.isStatic()) return entry.getValue(f);
        } catch (Exception ignored) {}
        return invoke(ctx, thread, entry, getter, "()Ljava/lang/Object;");
    }

    static Value invoke(Ctx ctx, ThreadReference thread, ObjectReference o, String name, String sig)
            throws Exception {
        if (ctx.invokes >= MAX_INVOKES_PER_STEP) throw new RuntimeException("invoke budget exhausted");
        ctx.invokes++;
        ClassType ct = (ClassType) o.referenceType();
        Method m = ct.concreteMethodByName(name, sig);
        if (m == null) throw new RuntimeException("no method " + name + sig + " on " + ct.name());
        return o.invokeMethod(thread, m, Collections.emptyList(), ObjectReference.INVOKE_SINGLE_THREADED);
    }

    // ------------------------------------------------------------ type utils

    static boolean typeIs(ObjectReference o, String name) {
        return o.referenceType().name().equals(name);
    }

    static boolean typeImplements(ObjectReference o, String ifaceName) {
        if (!(o.referenceType() instanceof ClassType ct)) return false;
        for (ClassType c = ct; c != null; c = c.superclass()) {
            if (c.name().equals(ifaceName)) return true;
        }
        try {
            for (InterfaceType it : ct.allInterfaces()) {
                if (it.name().equals(ifaceName)) return true;
            }
        } catch (ClassNotPreparedException ignored) {}
        return false;
    }

    static String simpleName(String fqn) {
        int dot = fqn.lastIndexOf('.');
        String s = dot >= 0 ? fqn.substring(dot + 1) : fqn;
        int dollar = s.lastIndexOf('$');
        return dollar >= 0 ? s.substring(dollar + 1) : s;
    }

    static String truncate(String s) {
        return s.length() <= MAX_STRING ? s : s.substring(0, MAX_STRING) + "…";
    }

    static void emit(String line) {
        out.println(line);
        out.flush();
    }

    // ------------------------------------------------------------------ json

    static class Json {
        static String str(String s) {
            if (s == null) return "null";
            StringBuilder sb = new StringBuilder(s.length() + 8);
            sb.append('"');
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                switch (c) {
                    case '"' -> sb.append("\\\"");
                    case '\\' -> sb.append("\\\\");
                    case '\n' -> sb.append("\\n");
                    case '\r' -> sb.append("\\r");
                    case '\t' -> sb.append("\\t");
                    case '\b' -> sb.append("\\b");
                    case '\f' -> sb.append("\\f");
                    default -> {
                        if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                        else sb.append(c);
                    }
                }
            }
            sb.append('"');
            return sb.toString();
        }
    }
}
