export type Lang = 'java' | 'python'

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
