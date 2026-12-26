import { simulateProgram } from '../engine/interpreter';
import { ExecutionStep, ExecutionTrace, LanguageMode } from '../types/execution';

export interface StackOperation {
  op: 'push' | 'pop';
  value?: number;
}

export interface DsTestCase {
  id: string;
  label: string;
  values: number[];
  secondValues?: number[];
  cycleIndex?: number;
  stackCapacity?: number;
  stackOps?: StackOperation[];
  expectedStack?: number[];
  expectedPopped?: number[];
  expectedMiddle?: number;
  expectedValues?: number[];
  note: string;
}

export type DsQuestionMode = 'middle' | 'sort' | 'merge' | 'cycle' | 'stack';

export interface DsQuestion {
  id: string;
  sectionId: string;
  title: string;
  difficulty: 'Beginner' | 'Easy' | 'Intermediate';
  expectedMode: DsQuestionMode;
  summary: string;
  evenRuleNote: string;
  hint: string;
  functionName: string;
  testCases: DsTestCase[];
  starterFunction: Record<LanguageMode, string>;
  solutionFunction: Record<LanguageMode, string>;
}

export interface DataStructureSection {
  id: string;
  name: string;
  tagline: string;
  available: boolean;
  questions: DsQuestion[];
}

export const FIND_MIDDLE_STARTER: Record<LanguageMode, string> = {
  c: `struct Node* findMiddle(struct Node *head) {
    struct Node *slow = head;
    struct Node *fast = head;

    // TODO: While fast != NULL && fast->next != NULL,
    // move slow 1 step forward and fast 2 steps forward.

    return slow;
}`,
  cpp: `Node* findMiddle(Node *head) {
    Node *slow = head;
    Node *fast = head;

    // TODO: While fast != NULL && fast->next != NULL,
    // move slow 1 step forward and fast 2 steps forward.

    return slow;
}`,
};

export const FIND_MIDDLE_SOLUTION: Record<LanguageMode, string> = {
  c: `struct Node* findMiddle(struct Node *head) {
    struct Node *slow = head;
    struct Node *fast = head;

    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
    }

    return slow;
}`,
  cpp: `Node* findMiddle(Node *head) {
    Node *slow = head;
    Node *fast = head;

    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
    }

    return slow;
}`,
};

export const MERGE_SORT_STARTER: Record<LanguageMode, string> = {
  c: `struct Node* getMiddle(struct Node *head) {
    struct Node *slow = head;
    struct Node *fast = head->next;
    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
    }
    return slow;
}

struct Node* mergeLists(struct Node *left, struct Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    struct Node *merged = NULL;
    if (left->data <= right->data) {
        merged = left;
        left = left->next;
    } else {
        merged = right;
        right = right->next;
    }
    struct Node *tail = merged;

    while (left != NULL && right != NULL) {
        if (left->data <= right->data) {
            tail->next = left;
            left = left->next;
        } else {
            tail->next = right;
            right = right->next;
        }
        tail = tail->next;
    }

    if (left != NULL) tail->next = left;
    if (right != NULL) tail->next = right;
    return merged;
}

struct Node* mergeSort(struct Node *head) {
    if (head == NULL || head->next == NULL) {
        return head;
    }

    // DIVIDING PART: find midpoint and split list into two halves
    struct Node *mid = getMiddle(head);
    struct Node *rightHalf = mid->next;
    mid->next = NULL;

    struct Node *left = mergeSort(head);
    struct Node *right = mergeSort(rightHalf);

    // MERGING PART: combine the two sorted halves
    return mergeLists(left, right);
}`,
  cpp: `Node* getMiddle(Node *head) {
    Node *slow = head;
    Node *fast = head->next;
    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
    }
    return slow;
}

Node* mergeLists(Node *left, Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    Node *merged = NULL;
    if (left->data <= right->data) {
        merged = left;
        left = left->next;
    } else {
        merged = right;
        right = right->next;
    }
    Node *tail = merged;

    while (left != NULL && right != NULL) {
        if (left->data <= right->data) {
            tail->next = left;
            left = left->next;
        } else {
            tail->next = right;
            right = right->next;
        }
        tail = tail->next;
    }

    if (left != NULL) tail->next = left;
    if (right != NULL) tail->next = right;
    return merged;
}

Node* mergeSort(Node *head) {
    if (head == NULL || head->next == NULL) {
        return head;
    }

    // DIVIDING PART: find midpoint and split list into two halves
    Node *mid = getMiddle(head);
    Node *rightHalf = mid->next;
    mid->next = NULL;

    Node *left = mergeSort(head);
    Node *right = mergeSort(rightHalf);

    // MERGING PART: combine the two sorted halves
    return mergeLists(left, right);
}`,
};

export const MERGE_SORT_SOLUTION: Record<LanguageMode, string> = {
  c: `struct Node* getMiddle(struct Node *head) {
    struct Node *slow = head;
    struct Node *fast = head->next;
    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
    }
    return slow;
}

struct Node* mergeLists(struct Node *left, struct Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    struct Node *merged = NULL;
    if (left->data <= right->data) {
        merged = left;
        left = left->next;
    } else {
        merged = right;
        right = right->next;
    }
    struct Node *tail = merged;

    while (left != NULL && right != NULL) {
        if (left->data <= right->data) {
            tail->next = left;
            left = left->next;
        } else {
            tail->next = right;
            right = right->next;
        }
        tail = tail->next;
    }

    if (left != NULL) tail->next = left;
    if (right != NULL) tail->next = right;
    return merged;
}

struct Node* mergeSort(struct Node *head) {
    if (head == NULL || head->next == NULL) {
        return head;
    }

    struct Node *mid = getMiddle(head);
    struct Node *rightHalf = mid->next;
    mid->next = NULL;

    struct Node *left = mergeSort(head);
    struct Node *right = mergeSort(rightHalf);

    return mergeLists(left, right);
}`,
  cpp: `Node* getMiddle(Node *head) {
    Node *slow = head;
    Node *fast = head->next;
    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
    }
    return slow;
}

Node* mergeLists(Node *left, Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    Node *merged = NULL;
    if (left->data <= right->data) {
        merged = left;
        left = left->next;
    } else {
        merged = right;
        right = right->next;
    }
    Node *tail = merged;

    while (left != NULL && right != NULL) {
        if (left->data <= right->data) {
            tail->next = left;
            left = left->next;
        } else {
            tail->next = right;
            right = right->next;
        }
        tail = tail->next;
    }

    if (left != NULL) tail->next = left;
    if (right != NULL) tail->next = right;
    return merged;
}

Node* mergeSort(Node *head) {
    if (head == NULL || head->next == NULL) {
        return head;
    }

    Node *mid = getMiddle(head);
    Node *rightHalf = mid->next;
    mid->next = NULL;

    Node *left = mergeSort(head);
    Node *right = mergeSort(rightHalf);

    return mergeLists(left, right);
}`,
};

export const MERGE_LISTS_STARTER: Record<LanguageMode, string> = {
  c: `struct Node* mergeLists(struct Node *left, struct Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    struct Node *merged = NULL;
    struct Node *tail = NULL;

    // TODO:
    // 1. Pick the smaller of left->data and right->data as merged (and tail),
    //    then advance that list pointer (left = left->next or right = right->next)
    // 2. While left != NULL && right != NULL, link tail->next to the smaller node,
    //    advance that list pointer, and move tail = tail->next
    // 3. Attach any remaining nodes from left or right to tail->next

    return merged;
}`,
  cpp: `Node* mergeLists(Node *left, Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    Node *merged = NULL;
    Node *tail = NULL;

    // TODO:
    // 1. Pick the smaller of left->data and right->data as merged (and tail),
    //    then advance that list pointer (left = left->next or right = right->next)
    // 2. While left != NULL && right != NULL, link tail->next to the smaller node,
    //    advance that list pointer, and move tail = tail->next
    // 3. Attach any remaining nodes from left or right to tail->next

    return merged;
}`,
};

export const MERGE_LISTS_SOLUTION: Record<LanguageMode, string> = {
  c: `struct Node* mergeLists(struct Node *left, struct Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    struct Node *merged = NULL;
    if (left->data <= right->data) {
        merged = left;
        left = left->next;
    } else {
        merged = right;
        right = right->next;
    }
    struct Node *tail = merged;

    while (left != NULL && right != NULL) {
        if (left->data <= right->data) {
            tail->next = left;
            left = left->next;
        } else {
            tail->next = right;
            right = right->next;
        }
        tail = tail->next;
    }

    if (left != NULL) tail->next = left;
    if (right != NULL) tail->next = right;
    return merged;
}`,
  cpp: `Node* mergeLists(Node *left, Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    Node *merged = NULL;
    if (left->data <= right->data) {
        merged = left;
        left = left->next;
    } else {
        merged = right;
        right = right->next;
    }
    Node *tail = merged;

    while (left != NULL && right != NULL) {
        if (left->data <= right->data) {
            tail->next = left;
            left = left->next;
        } else {
            tail->next = right;
            right = right->next;
        }
        tail = tail->next;
    }

    if (left != NULL) tail->next = left;
    if (right != NULL) tail->next = right;
    return merged;
}`,
};

export const MERGE_LISTS_RECURSIVE_STARTER: Record<LanguageMode, string> = {
  c: `struct Node* mergeLists(struct Node *left, struct Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    // TODO:
    // Recursively link the smaller node's ->next to mergeLists(...):
    // if (left->data <= right->data) {
    //     left->next = mergeLists(left->next, right);
    //     return left;
    // }

    return left;
}`,
  cpp: `Node* mergeLists(Node *left, Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    // TODO:
    // Recursively link the smaller node's ->next to mergeLists(...):
    // if (left->data <= right->data) {
    //     left->next = mergeLists(left->next, right);
    //     return left;
    // }

    return left;
}`,
};

export const MERGE_LISTS_RECURSIVE_SOLUTION: Record<LanguageMode, string> = {
  c: `struct Node* mergeLists(struct Node *left, struct Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    if (left->data <= right->data) {
        left->next = mergeLists(left->next, right);
        return left;
    } else {
        right->next = mergeLists(left, right->next);
        return right;
    }
}`,
  cpp: `Node* mergeLists(Node *left, Node *right) {
    if (left == NULL) return right;
    if (right == NULL) return left;

    if (left->data <= right->data) {
        left->next = mergeLists(left->next, right);
        return left;
    } else {
        right->next = mergeLists(left, right->next);
        return right;
    }
}`,
};

export const DETECT_LOOP_STARTER: Record<LanguageMode, string> = {
  c: `int detectLoop(struct Node *head) {
    struct Node *slow = head;
    struct Node *fast = head;

    // TODO: Move slow 1 step forward and fast 2 steps forward.
    // Return 1 when slow == fast (loop found), or 0 if fast reaches NULL.

    return 0;
}`,
  cpp: `bool detectLoop(Node *head) {
    Node *slow = head;
    Node *fast = head;

    // TODO: Move slow 1 step forward and fast 2 steps forward.
    // Return true when slow == fast (loop found), or false if fast reaches NULL.

    return false;
}`,
};

export const DETECT_LOOP_SOLUTION: Record<LanguageMode, string> = {
  c: `int detectLoop(struct Node *head) {
    struct Node *slow = head;
    struct Node *fast = head;

    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
        if (slow == fast) {
            return 1;
        }
    }

    return 0;
}`,
  cpp: `bool detectLoop(Node *head) {
    Node *slow = head;
    Node *fast = head;

    while (fast != NULL && fast->next != NULL) {
        slow = slow->next;
        fast = fast->next->next;
        if (slow == fast) {
            return true;
        }
    }

    return false;
}`,
};

export const DETECT_LOOP_TEST_CASES: DsTestCase[] = [
  {
    id: 'dl-cycle-mid',
    label: 'Test Case 1 (Loop at 30)',
    values: [10, 20, 30, 40, 50, 60, 70],
    cycleIndex: 2,
    note: 'Stem 10 -> 20 -> 30 entering 5-node ring (70 links back to 30) -> returns true / 1.',
  },
  {
    id: 'dl-no-cycle',
    label: 'Test Case 2 (No Loop)',
    values: [10, 20, 30, 40],
    cycleIndex: -1,
    note: 'Tail node (40) points to NULL -> returns false / 0.',
  },
  {
    id: 'dl-cycle-head',
    label: 'Test Case 3 (Loop to Head)',
    values: [1, 2, 3, 4],
    cycleIndex: 0,
    note: 'Tail node (4) links back to head node (1) -> returns true / 1.',
  },
];

export const MERGE_LISTS_TEST_CASES: DsTestCase[] = [
  {
    id: 'ml-interleaved',
    label: 'Test Case 1 (3 + 3 nodes)',
    values: [10, 30, 50],
    secondValues: [20, 40, 60],
    expectedValues: [10, 20, 30, 40, 50, 60],
    note: 'Interleaved sorted lists -> 10 -> 20 -> 30 -> 40 -> 50 -> 60.',
  },
  {
    id: 'ml-uneven',
    label: 'Test Case 2 (2 + 4 nodes)',
    values: [5, 35],
    secondValues: [10, 20, 40, 50],
    expectedValues: [5, 10, 20, 35, 40, 50],
    note: 'Uneven lengths with leftover right tail -> 5 -> 10 -> 20 -> 35 -> 40 -> 50.',
  },
  {
    id: 'ml-disjoint',
    label: 'Test Case 3 (Non-overlapping)',
    values: [10, 20],
    secondValues: [30, 40, 50],
    expectedValues: [10, 20, 30, 40, 50],
    note: 'All left nodes come before right nodes -> 10 -> 20 -> 30 -> 40 -> 50.',
  },
];

export const MERGE_SORT_TEST_CASES: DsTestCase[] = [
  {
    id: 'ms-4',
    label: 'Test Case 1 (4 nodes)',
    values: [40, 10, 30, 20],
    expectedValues: [10, 20, 30, 40],
    note: 'Unsorted 4 nodes -> sorted ascending: 10 -> 20 -> 30 -> 40.',
  },
  {
    id: 'ms-5',
    label: 'Test Case 2 (5 nodes)',
    values: [50, 10, 40, 20, 30],
    expectedValues: [10, 20, 30, 40, 50],
    note: 'Unsorted 5 nodes -> sorted ascending: 10 -> 20 -> 30 -> 40 -> 50.',
  },
  {
    id: 'ms-rev',
    label: 'Test Case 3 (Reverse)',
    values: [30, 20, 10],
    expectedValues: [10, 20, 30],
    note: 'Reverse order -> sorted ascending: 10 -> 20 -> 30.',
  },
];

export const STACK_CREATE_STARTER: Record<LanguageMode, string> = {
  c: `struct Stack* createStack(int capacity) {
    struct Stack *s = (struct Stack *)malloc(sizeof(struct Stack));
    s->data = (int *)malloc(capacity * sizeof(int));
    s->top = -1;
    s->capacity = capacity;
    return s;
}

void push(struct Stack *s, int value) {
    // TODO: If s->top == s->capacity - 1, print "Stack Overflow\\n" and return.
    // Otherwise increment s->top and store value at s->data[s->top].

}

int pop(struct Stack *s) {
    // TODO: If s->top == -1, print "Stack Underflow\\n" and return -1.
    // Otherwise read s->data[s->top], decrement s->top, and return it.

    return -1;
}`,
  cpp: `Stack* createStack(int capacity) {
    Stack *s = new Stack();
    s->data = new int[capacity];
    s->top = -1;
    s->capacity = capacity;
    return s;
}

void push(Stack *s, int value) {
    // TODO: If s->top == s->capacity - 1, print "Stack Overflow" and return.
    // Otherwise increment s->top and store value at s->data[s->top].

}

int pop(Stack *s) {
    // TODO: If s->top == -1, print "Stack Underflow" and return -1.
    // Otherwise read s->data[s->top], decrement s->top, and return it.

    return -1;
}`,
};

export const STACK_CREATE_SOLUTION: Record<LanguageMode, string> = {
  c: `struct Stack* createStack(int capacity) {
    struct Stack *s = (struct Stack *)malloc(sizeof(struct Stack));
    s->data = (int *)malloc(capacity * sizeof(int));
    s->top = -1;
    s->capacity = capacity;
    return s;
}

void push(struct Stack *s, int value) {
    if (s->top == s->capacity - 1) {
        printf("Stack Overflow\\n");
        return;
    }
    s->top = s->top + 1;
    s->data[s->top] = value;
}

int pop(struct Stack *s) {
    if (s->top == -1) {
        printf("Stack Underflow\\n");
        return -1;
    }
    int popped = s->data[s->top];
    s->top = s->top - 1;
    return popped;
}`,
  cpp: `Stack* createStack(int capacity) {
    Stack *s = new Stack();
    s->data = new int[capacity];
    s->top = -1;
    s->capacity = capacity;
    return s;
}

void push(Stack *s, int value) {
    if (s->top == s->capacity - 1) {
        cout << "Stack Overflow" << endl;
        return;
    }
    s->top = s->top + 1;
    s->data[s->top] = value;
}

int pop(Stack *s) {
    if (s->top == -1) {
        cout << "Stack Underflow" << endl;
        return -1;
    }
    int popped = s->data[s->top];
    s->top = s->top - 1;
    return popped;
}`,
};

export const STACK_TEST_CASES: DsTestCase[] = [
  {
    id: 'stack-basic',
    label: 'Test Case 1 (Push & Pop)',
    values: [10, 20, 30, 40, 50],
    stackCapacity: 5,
    stackOps: [
      { op: 'push', value: 10 },
      { op: 'push', value: 20 },
      { op: 'push', value: 30 },
      { op: 'pop' },
      { op: 'push', value: 40 },
      { op: 'pop' },
      { op: 'push', value: 50 },
    ],
    expectedStack: [10, 20, 50],
    expectedPopped: [30, 40],
    note: 'Push 10, 20, 30 -> Pop 30 -> Push 40 -> Pop 40 -> Push 50. Final stack: [10, 20, 50].',
  },
  {
    id: 'stack-lifo-drain',
    label: 'Test Case 2 (LIFO Drain)',
    values: [5, 15, 25],
    stackCapacity: 4,
    stackOps: [
      { op: 'push', value: 5 },
      { op: 'push', value: 15 },
      { op: 'push', value: 25 },
      { op: 'pop' },
      { op: 'pop' },
      { op: 'pop' },
    ],
    expectedStack: [],
    expectedPopped: [25, 15, 5],
    note: 'Last-In First-Out: pushing 5, 15, 25 and popping 3 times yields 25, 15, 5 and leaves top = -1.',
  },
  {
    id: 'stack-bounds',
    label: 'Test Case 3 (Overflow & Underflow)',
    values: [10, 20, 30, 40],
    stackCapacity: 3,
    stackOps: [
      { op: 'push', value: 10 },
      { op: 'push', value: 20 },
      { op: 'push', value: 30 },
      { op: 'push', value: 40 },
      { op: 'pop' },
      { op: 'pop' },
      { op: 'pop' },
      { op: 'pop' },
    ],
    expectedStack: [],
    expectedPopped: [30, 20, 10, -1],
    note: 'Capacity 3: push(40) triggers Overflow, 4th pop() triggers Underflow (-1).',
  },
];

export const DEFAULT_LINKED_LIST_TEST_CASES: DsTestCase[] = [
  {
    id: 'tc-odd',
    label: 'Test Case 1 (Odd: 5 nodes)',
    values: [10, 20, 30, 40, 50],
    expectedMiddle: 30,
    note: 'Odd length (5): exact center node is 30.',
  },
  {
    id: 'tc-even',
    label: 'Test Case 2 (Even: 4 nodes)',
    values: [10, 20, 30, 40],
    expectedMiddle: 30,
    note: 'Even length (4): two middle nodes (20, 30) -> returns second middle (30).',
  },
  {
    id: 'tc-single',
    label: 'Test Case 3 (Single node)',
    values: [7],
    expectedMiddle: 7,
    note: 'Single node: head is the middle element (7).',
  },
];

export const DATA_STRUCTURE_SECTIONS: DataStructureSection[] = [
  {
    id: 'linked-list',
    name: 'Linked List',
    tagline: 'Nodes, dynamic Heap memory & pointer traversal',
    available: true,
    questions: [
      {
        id: 'll-middle',
        sectionId: 'linked-list',
        title: 'Find the Middle Element of a Linked List',
        difficulty: 'Beginner',
        expectedMode: 'middle',
        summary:
          'Given the head pointer of a singly linked list in Heap memory, complete findMiddle(head) so it returns a pointer to the middle Node.',
        evenRuleNote:
          'If the list has an even number of nodes (two middle elements), return the second middle node.',
        hint: 'Use two pointers initialized to head: move `slow` by 1 step (`slow = slow->next;`) and `fast` by 2 steps (`fast = fast->next->next;`) inside `while (fast != NULL && fast->next != NULL)`. When `fast` reaches the end, `slow` is right at the middle!',
        functionName: 'findMiddle',
        testCases: DEFAULT_LINKED_LIST_TEST_CASES,
        starterFunction: FIND_MIDDLE_STARTER,
        solutionFunction: FIND_MIDDLE_SOLUTION,
      },
      {
        id: 'll-merge-sort',
        sectionId: 'linked-list',
        title: 'Merge Sort on Linked List',
        difficulty: 'Intermediate',
        expectedMode: 'sort',
        summary:
          'Sort a singly linked list in ascending order using recursive Merge Sort: split the list at the middle, recursively sort both halves, and merge them together.',
        evenRuleNote:
          'Watch the Recursion Call Stack grow on each split and the Left / Right sorted sub-lists merge back together node by node.',
        hint: 'Call `mid = getMiddle(head)`, set `rightHalf = mid->next;`, break the link with `mid->next = NULL;`, then call `left = mergeSort(head)`, `right = mergeSort(rightHalf)`, and `return mergeLists(left, right);`.',
        functionName: 'mergeSort',
        testCases: MERGE_SORT_TEST_CASES,
        starterFunction: MERGE_SORT_STARTER,
        solutionFunction: MERGE_SORT_SOLUTION,
      },
      {
        id: 'll-merge-lists',
        sectionId: 'linked-list',
        title: 'Merge Two Sorted Linked Lists',
        difficulty: 'Easy',
        expectedMode: 'merge',
        summary:
          'Given the head pointers of two sorted singly linked lists (left and right) in Heap memory, complete mergeLists(left, right) to combine them into a single sorted list.',
        evenRuleNote:
          'Compare left->data and right->data at each step, link the smaller node onto tail->next, and watch the Merging phase build the combined chain.',
        hint: 'First handle NULL inputs, pick the smaller head node as `merged` (and `tail = merged`), then loop `while (left != NULL && right != NULL)` linking `tail->next` to the smaller node. Finally attach whichever of `left` or `right` still has remaining nodes.',
        functionName: 'mergeLists',
        testCases: MERGE_LISTS_TEST_CASES,
        starterFunction: MERGE_LISTS_STARTER,
        solutionFunction: MERGE_LISTS_SOLUTION,
      },
      {
        id: 'll-merge-lists-recursive',
        sectionId: 'linked-list',
        title: 'Merge Two Sorted Lists (Recursive)',
        difficulty: 'Intermediate',
        expectedMode: 'merge',
        summary:
          'Merge two sorted linked lists using recursion: pick the smaller head node and link its ->next to the recursive call mergeLists(...).',
        evenRuleNote:
          'Watch the Call Stack push frames and leave an empty box after ->next while waiting for the next recursion result to return and link.',
        hint: 'If `left->data <= right->data`, assign `left->next = mergeLists(left->next, right); return left;` — otherwise assign `right->next = mergeLists(left, right->next); return right;`.',
        functionName: 'mergeLists',
        testCases: MERGE_LISTS_TEST_CASES,
        starterFunction: MERGE_LISTS_RECURSIVE_STARTER,
        solutionFunction: MERGE_LISTS_RECURSIVE_SOLUTION,
      },
      {
        id: 'll-detect-loop',
        sectionId: 'linked-list',
        title: 'Detect Loop in Linked List',
        difficulty: 'Easy',
        expectedMode: 'cycle',
        summary:
          "Use Floyd's Cycle-Finding (slow & fast pointer) algorithm to detect whether a singly linked list contains a cycle.",
        evenRuleNote:
          'Watch slow move 1 node and fast move 2 nodes per iteration; if a loop exists, fast wraps around the cycle link and meets slow.',
        hint: 'Initialize `slow = head` and `fast = head`. Inside `while (fast != NULL && fast->next != NULL)`, advance `slow = slow->next;` and `fast = fast->next->next;`. If `slow == fast`, return 1 / true; if the loop exits, return 0 / false.',
        functionName: 'detectLoop',
        testCases: DETECT_LOOP_TEST_CASES,
        starterFunction: DETECT_LOOP_STARTER,
        solutionFunction: DETECT_LOOP_SOLUTION,
      },
    ],
  },
  {
    id: 'stack-queue',
    name: 'Stack & Queue',
    tagline: 'LIFO push/pop & FIFO ring buffers',
    available: true,
    questions: [
      {
        id: 'stack-create-push-pop',
        sectionId: 'stack-queue',
        title: 'Create a Stack (Push & Pop)',
        difficulty: 'Beginner',
        expectedMode: 'stack',
        summary:
          'Create an array-backed Stack in Heap memory and implement push(s, value) and pop(s) following LIFO (Last-In, First-Out) order.',
        evenRuleNote:
          'Watch top start at -1, move upward as elements are pushed, and step downward as elements are popped off the top.',
        hint: 'In `push`, check `if (s->top == s->capacity - 1)` for overflow; otherwise increment `s->top` and assign `s->data[s->top] = value`. In `pop`, check `if (s->top == -1)` for underflow (return `-1`); otherwise read `s->data[s->top]`, decrement `s->top`, and return the popped value.',
        functionName: 'createStack',
        testCases: STACK_TEST_CASES,
        starterFunction: STACK_CREATE_STARTER,
        solutionFunction: STACK_CREATE_SOLUTION,
      },
    ],
  },
  {
    id: 'trees',
    name: 'Binary Trees',
    tagline: 'Recursive traversals & tree pointers',
    available: false,
    questions: [],
  },
  {
    id: 'graphs',
    name: 'Graphs',
    tagline: 'Adjacency lists, BFS & DFS',
    available: false,
    questions: [],
  },
];

const HARNESS_MARKER = '// === Test Case Harness';

/**
 * Compute expected middle value (second middle for even-length lists).
 */
export function computeExpectedMiddle(values: number[]): number {
  if (values.length === 0) return 0;
  return values[Math.floor(values.length / 2)];
}

export function computeExpectedSorted(values: number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

export function computeExpectedMerged(leftValues: number[], rightValues: number[]): number[] {
  return [...leftValues, ...rightValues].sort((a, b) => a - b);
}

export function computeExpectedHasCycle(cycleIndex?: number): boolean {
  return typeof cycleIndex === 'number' && cycleIndex >= 0;
}

export function computeExpectedStackState(
  ops: StackOperation[],
  capacity: number
): { stack: number[]; popped: number[] } {
  const safeCap = Math.max(2, Math.min(10, capacity));
  const stack: number[] = [];
  const popped: number[] = [];
  for (const item of ops) {
    if (item.op === 'push') {
      if (stack.length < safeCap) {
        stack.push(item.value ?? 0);
      }
    } else {
      if (stack.length === 0) {
        popped.push(-1);
      } else {
        popped.push(stack.pop()!);
      }
    }
  }
  return { stack, popped };
}

export function formatStackOpsInput(ops: StackOperation[]): string {
  return ops
    .map((o) => (o.op === 'push' ? `push ${o.value ?? 0}` : 'pop'))
    .join(', ');
}

export function parseStackOpsInput(raw: string, maxOps = 14): StackOperation[] {
  const tokens = raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, maxOps);

  const ops: StackOperation[] = [];
  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower === 'pop' || lower === 'pop()' || lower === '-') {
      ops.push({ op: 'pop' });
      continue;
    }
    const pushMatch = /^push(?:\s*\(\s*|\s+)(-?\d+)\s*\)?$/i.exec(tok);
    if (pushMatch) {
      ops.push({ op: 'push', value: parseInt(pushMatch[1], 10) });
      continue;
    }
    const numMatch = /^\+?(-?\d+)$/.exec(tok);
    if (numMatch) {
      ops.push({ op: 'push', value: parseInt(numMatch[1], 10) });
    }
  }
  return ops;
}

export interface WrappedProgramResult {
  fullCode: string;
  userLineOffset: number;
  userLineCount: number;
}

/**
 * Wrap the user's function-only code inside a full runnable C/C++ program with hidden `struct Node` and `main()`.
 */
export function wrapLinkedListProgram(
  language: LanguageMode,
  functionCode: string,
  values: number[],
  mode: DsQuestionMode = 'middle',
  secondValues: number[] = [],
  cycleIndex = -1
): WrappedProgramResult {
  const safeValues = values.length > 0 ? values : [10, 20, 30];
  const safeSecondValues = secondValues.length > 0 ? secondValues : [15, 25, 35];
  const normalizedCycleIndex =
    cycleIndex >= 0 && cycleIndex < safeValues.length ? cycleIndex : -1;
  const isCpp = language === 'cpp';
  const header = isCpp
    ? `#include <iostream>\nusing namespace std;\n\nstruct Node {\n    int data;\n    Node *next;\n};`
    : `#include <stdio.h>\n#include <stdlib.h>\n\nstruct Node {\n    int data;\n    struct Node *next;\n};`;

  const prefixLines = [header, '', '// === Complete this function ==='];
  const userLineOffset = prefixLines.join('\n').split('\n').length;
  const normalizedUserCode = functionCode.replace(/\r\n/g, '\n');
  const userLineCount = Math.max(1, normalizedUserCode.split('\n').length);

  const lines: string[] = [...prefixLines, normalizedUserCode, ''];
  const harnessDesc =
    mode === 'merge'
      ? `[${safeValues.join(' -> ')}] + [${safeSecondValues.join(' -> ')}]`
      : mode === 'cycle' && normalizedCycleIndex >= 0
        ? `${safeValues.join(' -> ')} (cycle -> idx ${normalizedCycleIndex})`
        : safeValues.join(' -> ');
  lines.push(`${HARNESS_MARKER} (${harnessDesc}) ===`);
  lines.push('int main() {');

  const nodeType = isCpp ? 'Node' : 'struct Node';
  const varNames: string[] = [];

  if (mode === 'merge') {
    const leftVars: string[] = [];
    for (let i = 0; i < safeValues.length; i++) {
      const varName = i === 0 ? 'left' : `l${i + 1}`;
      leftVars.push(varName);
      if (isCpp) {
        lines.push(`    Node *${varName} = new Node();`);
      } else {
        lines.push(`    struct Node *${varName} = (struct Node *)malloc(sizeof(struct Node));`);
      }
      lines.push(`    ${varName}->data = ${safeValues[i]};`);
      lines.push(`    ${varName}->next = NULL;`);
      if (i > 0) {
        lines.push(`    ${leftVars[i - 1]}->next = ${varName};`);
      }
    }

    const rightVars: string[] = [];
    for (let i = 0; i < safeSecondValues.length; i++) {
      const varName = i === 0 ? 'right' : `r${i + 1}`;
      rightVars.push(varName);
      if (isCpp) {
        lines.push(`    Node *${varName} = new Node();`);
      } else {
        lines.push(`    struct Node *${varName} = (struct Node *)malloc(sizeof(struct Node));`);
      }
      lines.push(`    ${varName}->data = ${safeSecondValues[i]};`);
      lines.push(`    ${varName}->next = NULL;`);
      if (i > 0) {
        lines.push(`    ${rightVars[i - 1]}->next = ${varName};`);
      }
    }

    lines.push(`    ${nodeType} *merged = mergeLists(left, right);`);
    lines.push(`    ${nodeType} *cur = merged;`);
    if (isCpp) {
      lines.push('    cout << "Merged list:";');
      lines.push('    while (cur != NULL) {');
      lines.push('        cout << " " << cur->data;');
      lines.push('        cur = cur->next;');
      lines.push('    }');
      lines.push('    cout << endl;');
    } else {
      lines.push('    printf("Merged list:");');
      lines.push('    while (cur != NULL) {');
      lines.push('        printf(" %d", cur->data);');
      lines.push('        cur = cur->next;');
      lines.push('    }');
      lines.push('    printf("\\n");');
    }
    lines.push('    while (merged != NULL) {');
    lines.push(`        ${nodeType} *tmp = merged;`);
    lines.push('        merged = merged->next;');
    lines.push(isCpp ? '        delete tmp;' : '        free(tmp);');
    lines.push('    }');
    lines.push('    return 0;');
    lines.push('}');

    return {
      fullCode: lines.join('\n'),
      userLineOffset,
      userLineCount,
    };
  }

  for (let i = 0; i < safeValues.length; i++) {
    const varName = i === 0 ? 'head' : `n${i + 1}`;
    varNames.push(varName);
    if (isCpp) {
      lines.push(`    Node *${varName} = new Node();`);
    } else {
      lines.push(`    struct Node *${varName} = (struct Node *)malloc(sizeof(struct Node));`);
    }
    lines.push(`    ${varName}->data = ${safeValues[i]};`);
    lines.push(`    ${varName}->next = NULL;`);
    if (i > 0) {
      const prevVar = varNames[i - 1];
      lines.push(`    ${prevVar}->next = ${varName};`);
    }
  }

  if (mode === 'sort') {
    lines.push(`    head = mergeSort(head);`);
    lines.push(`    ${nodeType} *cur = head;`);
    if (isCpp) {
      lines.push('    cout << "Sorted list:";');
      lines.push('    while (cur != NULL) {');
      lines.push('        cout << " " << cur->data;');
      lines.push('        cur = cur->next;');
      lines.push('    }');
      lines.push('    cout << endl;');
    } else {
      lines.push('    printf("Sorted list:");');
      lines.push('    while (cur != NULL) {');
      lines.push('        printf(" %d", cur->data);');
      lines.push('        cur = cur->next;');
      lines.push('    }');
      lines.push('    printf("\\n");');
    }
    lines.push('    while (head != NULL) {');
    lines.push(`        ${nodeType} *tmp = head;`);
    lines.push('        head = head->next;');
    lines.push(isCpp ? '        delete tmp;' : '        free(tmp);');
    lines.push('    }');
  } else if (mode === 'cycle') {
    const tailVar = varNames[varNames.length - 1];
    if (normalizedCycleIndex >= 0) {
      const targetVar = varNames[normalizedCycleIndex];
      lines.push(`    ${tailVar}->next = ${targetVar};`);
    }
    lines.push(`    ${isCpp ? 'bool' : 'int'} hasLoop = detectLoop(head);`);
    lines.push('    if (hasLoop) {');
    if (isCpp) {
      lines.push('        cout << "Loop detected: true" << endl;');
    } else {
      lines.push('        printf("Loop detected: true\\n");');
    }
    lines.push('    } else {');
    if (isCpp) {
      lines.push('        cout << "Loop detected: false" << endl;');
    } else {
      lines.push('        printf("Loop detected: false\\n");');
    }
    lines.push('    }');
    if (normalizedCycleIndex >= 0) {
      lines.push(`    ${tailVar}->next = NULL;`);
    }
    for (let i = varNames.length - 1; i >= 0; i--) {
      const varName = varNames[i];
      if (isCpp) {
        lines.push(`    delete ${varName};`);
      } else {
        lines.push(`    free(${varName});`);
      }
    }
  } else {
    lines.push(`    ${nodeType} *mid = findMiddle(head);`);
    lines.push('    if (mid != NULL) {');
    if (isCpp) {
      lines.push('        cout << "Middle element: " << mid->data << endl;');
    } else {
      lines.push('        printf("Middle element: %d\\n", mid->data);');
    }
    lines.push('    }');

    for (let i = varNames.length - 1; i >= 0; i--) {
      const varName = varNames[i];
      if (isCpp) {
        lines.push(`    delete ${varName};`);
      } else {
        lines.push(`    free(${varName});`);
      }
    }
  }
  lines.push('    return 0;');
  lines.push('}');

  return {
    fullCode: lines.join('\n'),
    userLineOffset,
    userLineCount,
  };
}

/**
 * Build a full runnable C or C++ linked list program around `functionCode` and `values`.
 */
export function buildLinkedListProgram(
  language: LanguageMode,
  functionCode: string,
  values: number[],
  mode: DsQuestionMode = 'middle',
  secondValues: number[] = [],
  cycleIndex = -1
): string {
  return wrapLinkedListProgram(language, functionCode, values, mode, secondValues, cycleIndex).fullCode;
}

/**
 * Execute a question using hidden `main()` test setup, then return ONLY the execution steps
 * inside `functionName` with `sourceLine` numbers mapped directly to the user's editor code.
 */
export function runLinkedListFunctionOnly(
  language: LanguageMode,
  userFunctionCode: string,
  values: number[],
  functionName = 'findMiddle',
  mode: DsQuestionMode = functionName === 'mergeSort'
    ? 'sort'
    : functionName === 'mergeLists'
      ? 'merge'
      : functionName === 'detectLoop'
        ? 'cycle'
        : 'middle',
  secondValues: number[] = [],
  cycleIndex = -1
): ExecutionTrace {
  const { fullCode, userLineOffset, userLineCount } = wrapLinkedListProgram(
    language,
    userFunctionCode,
    values,
    mode,
    secondValues,
    cycleIndex
  );
  const rawTrace = simulateProgram(fullCode, language);

  const remapLine = (line: number | undefined): number => {
    if (!line || line <= userLineOffset) return 1;
    const mapped = line - userLineOffset;
    return mapped > userLineCount ? userLineCount : mapped;
  };

  if (rawTrace.compileError) {
    return {
      ...rawTrace,
      compileError: {
        ...rawTrace.compileError,
        line: remapLine(rawTrace.compileError.line),
      },
      diagnostics: rawTrace.diagnostics.map((d) => ({
        ...d,
        line: remapLine(d.line),
      })),
    };
  }

  const entryIdx = rawTrace.steps.findIndex(
    (s) => s.activeFunction === functionName
  );
  if (entryIdx < 0) {
    return rawTrace;
  }

  const filteredSteps: ExecutionStep[] = [];
  for (let i = entryIdx; i < rawTrace.steps.length; i++) {
    const s = rawTrace.steps[i];
    const inTargetCall =
      s.activeFunction === functionName ||
      s.callStack.some((f) => f.functionName === functionName);
    if (!inTargetCall) break;

    const mainFrameIds = new Set(
      s.callStack.filter((f) => f.functionName === 'main').map((f) => f.frameId)
    );
    const filteredBlocks = s.blocks.filter(
      (b) => !b.frameId || !mainFrameIds.has(b.frameId)
    );
    const keptIds = new Set(filteredBlocks.map((b) => b.id));
    filteredBlocks.forEach((b) =>
      b.elements?.forEach((el) => keptIds.add(el.id))
    );

    const remappedLine = remapLine(s.sourceLine);
    filteredSteps.push({
      ...s,
      stepIndex: filteredSteps.length,
      sourceLine: remappedLine,
      blocks: filteredBlocks,
      pointerConnections: s.pointerConnections.filter((c) => keptIds.has(c.fromId)),
      callStack: s.callStack
        .filter((f) => f.functionName !== 'main')
        .map((f) => ({
          ...f,
          line: remapLine(f.line),
        })),
      error: s.error
        ? { ...s.error, line: remapLine(s.error.line) }
        : undefined,
    });
  }

  // Carry hidden main() stdout result onto the final step of findMiddle so console output is visible
  const finalRawStep = rawTrace.steps[rawTrace.steps.length - 1];
  if (filteredSteps.length > 0 && finalRawStep) {
    const lastIdx = filteredSteps.length - 1;
    filteredSteps[lastIdx] = {
      ...filteredSteps[lastIdx],
      consoleOutput: finalRawStep.consoleOutput || filteredSteps[lastIdx].consoleOutput,
      error: filteredSteps[lastIdx].error ?? (finalRawStep.error ? { ...finalRawStep.error, line: filteredSteps[lastIdx].sourceLine } : undefined),
    };
  }

  return {
    ...rawTrace,
    steps: filteredSteps,
  };
}

const STACK_TARGET_FUNCTIONS = new Set(['createStack', 'push', 'pop']);

/**
 * Wrap the user's Stack functions (`createStack`, `push`, `pop`) inside a hidden `main()`
 * that creates the Stack with `capacity` and executes each push/pop operation in `ops`.
 */
export function wrapStackProgram(
  language: LanguageMode,
  userCode: string,
  ops: StackOperation[],
  capacity = 5
): WrappedProgramResult {
  const safeCap = Math.max(2, Math.min(10, Math.trunc(capacity) || 5));
  const safeOps = ops.length > 0 ? ops : STACK_TEST_CASES[0].stackOps!;
  const isCpp = language === 'cpp';

  const header = isCpp
    ? `#include <iostream>\nusing namespace std;\n\nstruct Stack {\n    int *data;\n    int top;\n    int capacity;\n};`
    : `#include <stdio.h>\n#include <stdlib.h>\n\nstruct Stack {\n    int *data;\n    int top;\n    int capacity;\n};`;

  const prefixLines = [header, '', '// === Complete these functions ==='];
  const userLineOffset = prefixLines.join('\n').split('\n').length;
  const normalizedUserCode = userCode.replace(/\r\n/g, '\n');
  const userLineCount = Math.max(1, normalizedUserCode.split('\n').length);

  const stackType = isCpp ? 'Stack' : 'struct Stack';
  const opsDesc = safeOps
    .map((o) => (o.op === 'push' ? `push(${o.value ?? 0})` : 'pop()'))
    .join(', ');

  const lines: string[] = [
    ...prefixLines,
    normalizedUserCode,
    '',
    `${HARNESS_MARKER} (Stack cap=${safeCap}: ${opsDesc}) ===`,
    'int main() {',
    `    ${stackType} *s = createStack(${safeCap});`,
  ];

  const popVars: string[] = [];
  for (let i = 0; i < safeOps.length; i++) {
    const item = safeOps[i];
    if (item.op === 'push') {
      lines.push(`    push(s, ${Math.trunc(item.value ?? 0)});`);
    } else {
      const pVar = `popped_${popVars.length}`;
      popVars.push(pVar);
      lines.push(`    int ${pVar} = pop(s);`);
    }
  }

  lines.push('    if (s != NULL) {');
  if (isCpp) {
    lines.push('        cout << "Stack:";');
    lines.push('        for (int i = 0; i <= s->top; i++) {');
    lines.push('            cout << " " << s->data[i];');
    lines.push('        }');
    lines.push('        cout << endl;');
    lines.push('        cout << "Popped:";');
    for (const pv of popVars) {
      lines.push(`        cout << " " << ${pv};`);
    }
    lines.push('        cout << endl;');
    lines.push('        delete[] s->data;');
    lines.push('        delete s;');
  } else {
    lines.push('        printf("Stack:");');
    lines.push('        for (int i = 0; i <= s->top; i++) {');
    lines.push('            printf(" %d", s->data[i]);');
    lines.push('        }');
    lines.push('        printf("\\n");');
    lines.push('        printf("Popped:");');
    for (const pv of popVars) {
      lines.push(`        printf(" %d", ${pv});`);
    }
    lines.push('        printf("\\n");');
    lines.push('        free(s->data);');
    lines.push('        free(s);');
  }
  lines.push('    }');
  lines.push('    return 0;');
  lines.push('}');

  return {
    fullCode: lines.join('\n'),
    userLineOffset,
    userLineCount,
  };
}

/**
 * Execute the Stack program and return steps inside `createStack`, `push`, and `pop`
 * with `sourceLine` numbers mapped directly to the user's editor code.
 */
export function runStackProgramOnly(
  language: LanguageMode,
  userCode: string,
  ops: StackOperation[],
  capacity = 5
): ExecutionTrace {
  const { fullCode, userLineOffset, userLineCount } = wrapStackProgram(
    language,
    userCode,
    ops,
    capacity
  );
  const rawTrace = simulateProgram(fullCode, language);

  const remapLine = (line: number | undefined): number => {
    if (!line || line <= userLineOffset) return 1;
    const mapped = line - userLineOffset;
    return mapped > userLineCount ? userLineCount : mapped;
  };

  if (rawTrace.compileError) {
    return {
      ...rawTrace,
      compileError: {
        ...rawTrace.compileError,
        line: remapLine(rawTrace.compileError.line),
      },
      diagnostics: rawTrace.diagnostics.map((d) => ({
        ...d,
        line: remapLine(d.line),
      })),
    };
  }

  const filteredSteps: ExecutionStep[] = [];
  for (let i = 0; i < rawTrace.steps.length; i++) {
    const s = rawTrace.steps[i];
    const inTargetFn =
      STACK_TARGET_FUNCTIONS.has(s.activeFunction) ||
      s.callStack.some((f) => STACK_TARGET_FUNCTIONS.has(f.functionName));
    if (!inTargetFn) continue;

    // Stop capturing once main's cleanup/printing starts after all ops (not applicable inside target fns,
    // unless a user calls something unexpected).
    const mainFrameIds = new Set(
      s.callStack.filter((f) => f.functionName === 'main').map((f) => f.frameId)
    );
    const filteredBlocks = s.blocks.filter(
      (b) => !b.frameId || !mainFrameIds.has(b.frameId)
    );
    const keptIds = new Set(filteredBlocks.map((b) => b.id));
    filteredBlocks.forEach((b) =>
      b.elements?.forEach((el) => keptIds.add(el.id))
    );

    const remappedLine = remapLine(s.sourceLine);
    filteredSteps.push({
      ...s,
      stepIndex: filteredSteps.length,
      sourceLine: remappedLine,
      blocks: filteredBlocks,
      pointerConnections: s.pointerConnections.filter((c) => keptIds.has(c.fromId)),
      callStack: s.callStack
        .filter((f) => f.functionName !== 'main')
        .map((f) => ({
          ...f,
          line: remapLine(f.line),
        })),
      error: s.error
        ? { ...s.error, line: remapLine(s.error.line) }
        : undefined,
    });
  }

  if (filteredSteps.length === 0) {
    return rawTrace;
  }

  const finalRawStep = rawTrace.steps[rawTrace.steps.length - 1];
  if (finalRawStep) {
    const lastIdx = filteredSteps.length - 1;
    filteredSteps[lastIdx] = {
      ...filteredSteps[lastIdx],
      consoleOutput: finalRawStep.consoleOutput || filteredSteps[lastIdx].consoleOutput,
      error:
        filteredSteps[lastIdx].error ??
        (finalRawStep.error
          ? { ...finalRawStep.error, line: filteredSteps[lastIdx].sourceLine }
          : undefined),
    };
  }

  return {
    ...rawTrace,
    steps: filteredSteps,
  };
}

/**
 * Extract the user's editable prefix above `int main()` (starting after `struct Node { ... };`
 * if present, otherwise keeping the full prefix above `int main()`).
 */
export function extractUserPrefixForHarness(fullCode: string): string {
  const harnessIdx = fullCode.indexOf(HARNESS_MARKER);
  const mainMatch = /\bint\s+main\s*\(/.exec(fullCode);
  const cutIdx =
    harnessIdx >= 0 ? harnessIdx : mainMatch ? mainMatch.index : fullCode.length;
  return fullCode.slice(0, cutIdx).trimEnd();
}

/**
 * Rebuild a C/C++ program using updated `values` while preserving any edits the user made above `int main()`.
 */
export function rebuildProgramWithTestCase(
  fullCode: string,
  language: LanguageMode,
  values: number[]
): string {
  const prefix = extractUserPrefixForHarness(fullCode);
  const fnOnly = prefix.replace(/[\s\S]*?\/\/ === Complete this function ===\s*/, '').trim();
  if (fnOnly && prefix.includes('// === Complete this function ===')) {
    return buildLinkedListProgram(language, fnOnly, values);
  }
  // Fallback: keep user's entire prefix (includes struct Node + their functions) and append main()
  const safeValues = values.length > 0 ? values : [10, 20, 30];
  const fullGenerated = buildLinkedListProgram(language, '', safeValues);
  const genHarnessIdx = fullGenerated.indexOf(HARNESS_MARKER);
  const genMain = genHarnessIdx >= 0 ? fullGenerated.slice(genHarnessIdx) : '';
  return `${prefix}\n\n${genMain}`;
}
