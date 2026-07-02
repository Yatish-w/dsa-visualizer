export type Lang = 'java' | 'python'

export interface Example {
  name: string
  pattern: string
  language: Lang
  code: string
}

const PY_REVERSE_LIST = `class ListNode:
    def __init__(self, val):
        self.val = val
        self.next = None

def reverse(head):
    prev, curr = None, head
    while curr:
        nxt = curr.next
        curr.next = prev
        prev = curr
        curr = nxt
    return prev

head = None
for i in range(5, 0, -1):
    n = ListNode(i)
    n.next = head
    head = n

rev = reverse(head)
out = []
while rev:
    out.append(rev.val)
    rev = rev.next
print(out)
`

const JAVA_REVERSE_LIST = `public class ReverseList {
    static class ListNode {
        int val;
        ListNode next;
        ListNode(int val) { this.val = val; }
    }

    public static void main(String[] args) {
        ListNode head = null;
        for (int i = 5; i >= 1; i--) {
            ListNode n = new ListNode(i);
            n.next = head;
            head = n;
        }
        ListNode rev = reverse(head);
        StringBuilder sb = new StringBuilder();
        while (rev != null) {
            sb.append(rev.val).append(" ");
            rev = rev.next;
        }
        System.out.println(sb.toString().trim());
    }

    static ListNode reverse(ListNode head) {
        ListNode prev = null;
        ListNode curr = head;
        while (curr != null) {
            ListNode nxt = curr.next;
            curr.next = prev;
            prev = curr;
            curr = nxt;
        }
        return prev;
    }
}
`

export const DEFAULT_CODE: Record<Lang, string> = {
  java: JAVA_REVERSE_LIST,
  python: PY_REVERSE_LIST,
}

export const EXAMPLES: Example[] = [
  {
    name: 'Two Sum (hashmap)',
    pattern: 'Arrays & Hashing',
    language: 'python',
    code: `nums = [2, 7, 11, 15]
target = 18

seen = {}
ans = None
for i, x in enumerate(nums):
    need = target - x
    if need in seen:
        ans = [seen[need], i]
        break
    seen[x] = i

print(ans)
`,
  },
  {
    name: 'Two Sum II (sorted, two pointers)',
    pattern: 'Two Pointers',
    language: 'python',
    code: `nums = [1, 3, 4, 6, 8, 11]
target = 10

l = 0
r = len(nums) - 1
ans = None
while l < r:
    s = nums[l] + nums[r]
    if s == target:
        ans = [l, r]
        break
    if s < target:
        l += 1
    else:
        r -= 1

print(ans)
`,
  },
  {
    name: 'Longest substring w/o repeats',
    pattern: 'Sliding Window',
    language: 'python',
    code: `s = "abcabcbb"

seen = {}
best = 0
l = 0
for r in range(len(s)):
    ch = s[r]
    if ch in seen and seen[ch] >= l:
        l = seen[ch] + 1
    seen[ch] = r
    window = r - l + 1
    best = max(best, window)

print(best)
`,
  },
  {
    name: 'Valid parentheses',
    pattern: 'Stack',
    language: 'python',
    code: `s = "([{}])"
pairs = {")": "(", "]": "[", "}": "{"}

stack = []
ok = True
for ch in s:
    if ch in "([{":
        stack.append(ch)
    else:
        if not stack or stack[-1] != pairs[ch]:
            ok = False
            break
        stack.pop()

print(ok and not stack)
`,
  },
  {
    name: 'Binary search',
    pattern: 'Binary Search',
    language: 'python',
    code: `nums = [1, 3, 5, 7, 9, 11, 13]
target = 9

lo = 0
hi = len(nums) - 1
found = -1
while lo <= hi:
    mid = (lo + hi) // 2
    if nums[mid] == target:
        found = mid
        break
    if nums[mid] < target:
        lo = mid + 1
    else:
        hi = mid - 1

print(found)
`,
  },
  {
    name: 'Reverse linked list',
    pattern: 'Linked List',
    language: 'python',
    code: PY_REVERSE_LIST,
  },
  {
    name: 'BST inorder traversal',
    pattern: 'Trees',
    language: 'python',
    code: `class TreeNode:
    def __init__(self, val):
        self.val = val
        self.left = None
        self.right = None

root = TreeNode(4)
root.left = TreeNode(2)
root.right = TreeNode(6)
root.left.left = TreeNode(1)
root.left.right = TreeNode(3)

result = []

def inorder(node):
    if node is None:
        return
    inorder(node.left)
    result.append(node.val)
    inorder(node.right)

inorder(root)
print(result)
`,
  },
  {
    name: 'Kth largest (heap)',
    pattern: 'Heap / Priority Queue',
    language: 'python',
    code: `import heapq

nums = [5, 1, 9, 3, 7, 4]
k = 3

heap = []
for x in nums:
    heapq.heappush(heap, x)
    if len(heap) > k:
        heapq.heappop(heap)

print(heap[0])
`,
  },
  {
    name: 'Subsets',
    pattern: 'Backtracking',
    language: 'python',
    code: `nums = [1, 2, 3]
res = []

def dfs(i, path):
    if i == len(nums):
        res.append(path[:])
        return
    dfs(i + 1, path)
    path.append(nums[i])
    dfs(i + 1, path)
    path.pop()

dfs(0, [])
print(res)
`,
  },
  {
    name: 'Number of islands (grid DFS)',
    pattern: 'Graphs',
    language: 'python',
    code: `grid = [
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 1],
]

rows = len(grid)
cols = len(grid[0])

def sink(r, c):
    if r < 0 or r >= rows or c < 0 or c >= cols or grid[r][c] == 0:
        return
    grid[r][c] = 0
    sink(r + 1, c)
    sink(r - 1, c)
    sink(r, c + 1)
    sink(r, c - 1)

count = 0
for r in range(rows):
    for c in range(cols):
        if grid[r][c] == 1:
            count += 1
            sink(r, c)

print(count)
`,
  },
  {
    name: 'Climbing stairs',
    pattern: '1-D DP',
    language: 'python',
    code: `n = 8

dp = [0] * (n + 1)
dp[0] = 1
dp[1] = 1
for i in range(2, n + 1):
    dp[i] = dp[i - 1] + dp[i - 2]

print(dp[n])
`,
  },
  {
    name: 'Unique paths (grid DP)',
    pattern: '2-D DP',
    language: 'python',
    code: `m, n = 3, 4

dp = [[1] * n for _ in range(m)]
for i in range(1, m):
    for j in range(1, n):
        dp[i][j] = dp[i - 1][j] + dp[i][j - 1]

print(dp[m - 1][n - 1])
`,
  },
  {
    name: 'Merge intervals',
    pattern: 'Intervals',
    language: 'python',
    code: `intervals = [[1, 3], [2, 6], [8, 10], [9, 12]]
intervals.sort()

merged = []
for iv in intervals:
    if merged and iv[0] <= merged[-1][1]:
        merged[-1][1] = max(merged[-1][1], iv[1])
    else:
        merged.append(iv)

print(merged)
`,
  },
  {
    name: 'Max subarray (Kadane)',
    pattern: 'Greedy',
    language: 'python',
    code: `nums = [-2, 1, -3, 4, -1, 2, 1, -5, 4]

best = nums[0]
cur = nums[0]
for i in range(1, len(nums)):
    cur = max(nums[i], cur + nums[i])
    best = max(best, cur)

print(best)
`,
  },
  {
    name: 'Reverse linked list (Java)',
    pattern: 'Linked List',
    language: 'java',
    code: JAVA_REVERSE_LIST,
  },
  {
    name: 'Two Sum hashmap (Java)',
    pattern: 'Arrays & Hashing',
    language: 'java',
    code: `import java.util.HashMap;
import java.util.Map;

public class TwoSum {
    public static void main(String[] args) {
        int[] nums = {2, 7, 11, 15};
        int[] result = twoSum(nums, 18);
        System.out.println(result[0] + "," + result[1]);
    }

    static int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int need = target - nums[i];
            if (seen.containsKey(need)) {
                return new int[]{seen.get(need), i};
            }
            seen.put(nums[i], i);
        }
        return new int[]{-1, -1};
    }
}
`,
  },
  {
    name: 'BST inorder traversal (Java)',
    pattern: 'Trees',
    language: 'java',
    code: `import java.util.ArrayList;
import java.util.List;

public class TreeTraversal {
    static class TreeNode {
        int val;
        TreeNode left, right;
        TreeNode(int val) { this.val = val; }
    }

    public static void main(String[] args) {
        TreeNode root = new TreeNode(4);
        root.left = new TreeNode(2);
        root.right = new TreeNode(6);
        root.left.left = new TreeNode(1);
        root.left.right = new TreeNode(3);

        List<Integer> result = new ArrayList<>();
        inorder(root, result);
        System.out.println(result);
    }

    static void inorder(TreeNode node, List<Integer> result) {
        if (node == null) return;
        inorder(node.left, result);
        result.add(node.val);
        inorder(node.right, result);
    }
}
`,
  },
]
