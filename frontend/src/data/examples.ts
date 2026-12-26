import { LanguageMode } from '../types/execution';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export interface ExampleProgram {
  id: string;
  title: string;
  difficulty: DifficultyLevel;
  language: LanguageMode;
  objective: string;
  code: string;
}

export const EXAMPLES: ExampleProgram[] = [
  {
    id: 'heap-stack-growth',
    title: 'Pointers, Heap Growth & Stack Shrink',
    difficulty: 'beginner',
    language: 'c',
    objective:
      'Watch Stack grow downward on function calls and shrink on return, while dynamic Heap blocks (malloc) grow upward.',
    code: `#include <stdio.h>
#include <stdlib.h>

int *create_pair(int first, int second) {
    int temp = first + second;
    int *arr = (int *)malloc(2 * sizeof(int));
    arr[0] = first;
    arr[1] = temp;
    return arr;
}

int main() {
    int local = 10;
    int *ptr = &local;
    *ptr = 25;

    int *heapArr = create_pair(local, 15);
    int *extra = (int *)malloc(sizeof(int));
    *extra = 99;

    printf("heapArr=[%d, %d], extra=%d\\n", heapArr[0], heapArr[1], *extra);
    free(extra);
    free(heapArr);
    return 0;
}`,
  },
  {
    id: 'variables-types',
    title: 'Variables & Data Types',
    difficulty: 'beginner',
    language: 'c',
    objective:
      'See how int, char, and float variables occupy different numbers of bytes at distinct Stack addresses.',
    code: `#include <stdio.h>

int main() {
    int a = 10;
    char b = 'A';
    float c = 5.5;

    int sum = a + 5;
    printf("a=%d, b=%c, c=%.1f, sum=%d\\n", a, b, c, sum);
    return 0;
}`,
  },
  {
    id: 'arithmetic-reassignment',
    title: 'Arithmetic & Reassignment',
    difficulty: 'beginner',
    language: 'c',
    objective:
      'Hover over each line to see how the CPU loads values from memory into registers, adds them, and writes back.',
    code: `#include <stdio.h>

int main() {
    int a = 12;
    int b = 8;
    int c = a + b;

    a = a + 5;
    c = c * 2;
    printf("a=%d, c=%d\\n", a, c);
    return 0;
}`,
  },
  {
    id: 'conditionals',
    title: 'Conditional Statements (if/else)',
    difficulty: 'beginner',
    language: 'c',
    objective:
      'Observe how conditional branches select which statements execute and update memory.',
    code: `#include <stdio.h>

int main() {
    int score = 85;
    char grade = 'F';

    if (score >= 90) {
        grade = 'A';
    } else if (score >= 80) {
        grade = 'B';
    } else {
        grade = 'C';
    }

    printf("Score %d -> Grade %c\\n", score, grade);
    return 0;
}`,
  },
  {
    id: 'loops',
    title: 'Loops (for & while)',
    difficulty: 'beginner',
    language: 'c',
    objective:
      'Watch loop counter and accumulator variables mutate repeatedly inside the same memory addresses.',
    code: `#include <stdio.h>

int main() {
    int total = 0;
    for (int i = 1; i <= 4; i++) {
        total += i;
    }

    int countdown = 2;
    while (countdown > 0) {
        countdown--;
    }

    printf("total=%d\\n", total);
    return 0;
}`,
  },
  {
    id: 'pointers-basics',
    title: 'Pointers & Dereferencing',
    difficulty: 'intermediate',
    language: 'c',
    objective:
      'Visualize how a pointer stores the address of another variable (&a) and modifies it remotely (*p = 50).',
    code: `#include <stdio.h>

int main() {
    int a = 10;
    int b = 25;
    int *p = &a;

    *p = 50;
    p = &b;
    *p = 99;

    int *empty = NULL;
    printf("a=%d, b=%d, empty=%p\\n", a, b, empty);
    return 0;
}`,
  },
  {
    id: 'arrays-contiguous',
    title: 'Arrays in Contiguous Memory',
    difficulty: 'intermediate',
    language: 'c',
    objective:
      'See four adjacent integer cells laid out side-by-side in memory and watch arr[2] = 99 update a single cell.',
    code: `#include <stdio.h>

int main() {
    int arr[4] = {10, 20, 30, 40};
    arr[2] = 99;

    int *ptr = arr;
    *(ptr + 1) = 77;

    printf("arr[1]=%d, arr[2]=%d\\n", arr[1], arr[2]);
    return 0;
}`,
  },
  {
    id: 'strings-char-array',
    title: 'Strings & Null Terminator',
    difficulty: 'intermediate',
    language: 'c',
    objective:
      'Discover how C strings are arrays of 1-byte characters ending with a special \\0 (zero) byte.',
    code: `#include <stdio.h>

int main() {
    char word[] = "CODE";
    word[0] = 'M';
    printf("Word: %s\\n", word);
    return 0;
}`,
  },
  {
    id: 'pass-by-value-ref-ptr',
    title: 'Pass by Value vs Reference vs Pointer',
    difficulty: 'intermediate',
    language: 'cpp',
    objective:
      'Compare how passing by value (copy), passing by reference (& alias), and passing by pointer (* address) affect the caller’s memory.',
    code: `#include <iostream>
using namespace std;

void by_value(int x) {
    x = x + 100; // Only modifies the copy!
}

void by_reference(int &x) {
    x = x + 10; // Modifies original directly!
}

void by_pointer(int *p) {
    *p = *p + 5; // Follows pointer to modify original!
}

int main() {
    int score = 10;
    by_value(score);
    by_reference(score);
    by_pointer(&score);
    cout << "Final score = " << score << endl;
    return 0;
}`,
  },
  {
    id: 'functions-stack-frames',
    title: 'Function Calls & Stack Frames',
    difficulty: 'intermediate',
    language: 'c',
    objective:
      'Watch a new Stack Frame get created when add() is called and removed when it returns to main().',
    code: `#include <stdio.h>

int add(int a, int b) {
    int result = a + b;
    return result;
}

int main() {
    int x = add(10, 20);
    printf("x=%d\\n", x);
    return 0;
}`,
  },
  {
    id: 'recursion-frames',
    title: 'Recursion & Multiple Frames',
    difficulty: 'intermediate',
    language: 'c',
    objective:
      'See how each recursive call allocates its own independent Stack Frame with its own parameter n.',
    code: `#include <stdio.h>

int factorial(int n) {
    if (n <= 1) {
        return 1;
    }
    int sub = factorial(n - 1);
    return n * sub;
}

int main() {
    int ans = factorial(3);
    printf("3! = %d\\n", ans);
    return 0;
}`,
  },
  {
    id: 'structs-layout',
    title: 'Structures (struct) Layout',
    difficulty: 'intermediate',
    language: 'c',
    objective:
      'Inspect how struct fields sit inside one combined memory block.',
    code: `#include <stdio.h>

struct Point {
    int x;
    int y;
};

int main() {
    struct Point p1 = {10, 20};
    struct Point *ptr = &p1;
    ptr->y = 45;
    printf("Point: (%d, %d)\\n", p1.x, p1.y);
    return 0;
}`,
  },
  {
    id: 'stack-vs-heap',
    title: 'Stack vs Heap (malloc & free)',
    difficulty: 'advanced',
    language: 'c',
    objective:
      'Compare global (.data), local (Stack), pointer (Stack), and dynamic (Heap) memory regions.',
    code: `#include <stdio.h>
#include <stdlib.h>

int global = 100;

int main() {
    int local = 20;
    int *p = (int *)malloc(sizeof(int));
    if (p == NULL) {
        return 1;
    }
    *p = 50;
    printf("local=%d, *p=%d, global=%d\\n", local, *p, global);
    free(p);
    p = NULL;
    return 0;
}`,
  },
  {
    id: 'double-pointers',
    title: 'Double Pointers (**pp)',
    difficulty: 'advanced',
    language: 'c',
    objective:
      'Follow two hops of pointer arrows: pp -> p -> x.',
    code: `#include <stdio.h>

int main() {
    int x = 258;
    int *p = &x;
    int **pp = &p;

    **pp = 515;
    printf("x=%d\\n", x);
    return 0;
}`,
  },
  {
    id: 'linked-list',
    title: 'Dynamic Linked List Nodes',
    difficulty: 'advanced',
    language: 'c',
    objective:
      'See heap-allocated struct nodes connected together with pointer arrows.',
    code: `#include <stdio.h>
#include <stdlib.h>

struct Node {
    int data;
    struct Node *next;
};

int main() {
    struct Node *first = (struct Node *)malloc(sizeof(struct Node));
    struct Node *second = (struct Node *)malloc(sizeof(struct Node));

    first->data = 10;
    first->next = second;
    second->data = 20;
    second->next = NULL;

    printf("Nodes: %d -> %d\\n", first->data, first->next->data);
    free(second);
    free(first);
    return 0;
}`,
  },
  {
    id: 'cpp-classes',
    title: 'C++ Classes, Constructors & Destructors',
    difficulty: 'advanced',
    language: 'cpp',
    objective:
      'Watch C++ constructors initialize object memory and destructors run automatically when leaving scope.',
    code: `#include <iostream>
using namespace std;

class Box {
public:
    int width;
    Box(int w) {
        width = w;
        cout << "Constructed Box\\n";
    }
    ~Box() {
        cout << "Destroyed Box\\n";
    }
};

int main() {
    Box b(42);
    cout << "Width: " << b.width << endl;
    return 0;
}`,
  },
  {
    id: 'dangling-pointer-error',
    title: 'Dangling Pointer Error Detection',
    difficulty: 'advanced',
    language: 'c',
    objective:
      'Understand why accessing memory after free(p) is dangerous and how CodeLenzs catches it.',
    code: `#include <stdio.h>
#include <stdlib.h>

int main() {
    int *p = (int *)malloc(sizeof(int));
    *p = 77;
    free(p);
    *p = 88; // Danger: p is now a dangling pointer!
    return 0;
}`,
  },
];
