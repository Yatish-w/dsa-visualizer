export const DEFAULT_CODE = `public class ReverseList {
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
