import { FunctionDecl, Stmt, TypeSpec } from '../engine/ast';
import { formatAddress, formatTypeName } from '../engine/memoryModel';
import { parseProgram } from '../engine/parser';
import {
  AssemblyInstruction,
  ExecutionStep,
  LanguageMode,
  LearningMode,
  MemoryBlockData,
} from '../types/execution';
import {
  AstDeclMeta,
  buildHowToSay,
  buildSingleVariableHoverInfo,
  HoveredVariableInfo,
} from '../utils/hoverVariableInfo';

export type SyntaxCategory =
  | 'Type'
  | 'Storage Class'
  | 'Qualifier'
  | 'Keyword'
  | 'Function'
  | 'Constant'
  | 'Stream'
  | 'Header'
  | 'Preprocessor'
  | 'Operator'
  | 'Punctuation'
  | 'Literal';

export interface SyntaxHoverEntry {
  key: string;
  title: string;
  category: SyntaxCategory;
  syntax: string;
  description: string;
  memoryNote?: string;
  returnType?: string;
  paramTypes?: string;
  summaryLines?: string[];
}

export interface UserFunctionEntry {
  name: string;
  returnType: string;
  params: { name: string; type: string; passingMode: 'value' | 'reference' | 'pointer' }[];
  line: number;
  textAddress: string;
  description: string;
  summaryLines: string[];
}

export interface UserStructEntry {
  name: string;
  isClass: boolean;
  line: number;
  fields: { name: string; type: string }[];
  hasConstructors: boolean;
  hasDestructor: boolean;
}

export interface UserFieldEntry {
  structName: string;
  isClass: boolean;
  fieldName: string;
  fieldType: string;
  typeSpec?: TypeSpec;
  howToSay?: string;
  mutabilityRule?: string;
  line: number;
}

export interface UserMacroEntry {
  name: string;
  value: string;
  line: number;
}

export interface UserSymbolIndex {
  codeHash: string;
  language: LanguageMode;
  updatedAt: number;
  varsByName: Map<string, AstDeclMeta[]>;
  funcsByName: Map<string, UserFunctionEntry>;
  structsByName: Map<string, UserStructEntry>;
  fieldsByName: Map<string, UserFieldEntry[]>;
  macrosByName: Map<string, UserMacroEntry>;
  functionRanges: { name: string; startLine: number; endLine: number }[];
}

export type HoveredTargetInfo =
  | {
      kind: 'variable';
      token: string;
      variable: HoveredVariableInfo;
      instructions: AssemblyInstruction[];
    }
  | {
      kind: 'function';
      token: string;
      fn: UserFunctionEntry;
      instructions: AssemblyInstruction[];
    }
  | {
      kind: 'struct';
      token: string;
      structInfo: UserStructEntry;
      instructions: AssemblyInstruction[];
    }
  | {
      kind: 'field';
      token: string;
      field: UserFieldEntry;
      instructions: AssemblyInstruction[];
    }
  | {
      kind: 'macro';
      token: string;
      macro: UserMacroEntry;
      instructions: AssemblyInstruction[];
    }
  | {
      kind: 'syntax';
      token: string;
      syntaxEntry: SyntaxHoverEntry;
      instructions: AssemblyInstruction[];
    }
  | {
      kind: 'line-assembly';
      token: string;
      instructions: AssemblyInstruction[];
    };

// ============================================================================
// 1. Pre-seeded Built-in C / C++ Syntax Knowledge Store (instant O(1) lookup)
// ============================================================================

const BUILTIN_SYNTAX_LIST: SyntaxHoverEntry[] = [
  // Primitive & modifier types
  {
    key: 'int',
    title: 'int',
    category: 'Type',
    syntax: 'int x = 10;',
    description: 'Signed integer type for whole numbers.',
    memoryNote: 'Typically occupies 4 bytes (32 bits) in Stack, Heap, or Global memory.',
  },
  {
    key: 'char',
    title: 'char',
    category: 'Type',
    syntax: "char c = 'A';",
    description: 'Single-character type storing an ASCII/integer byte.',
    memoryNote: 'Always occupies exactly 1 byte (8 bits).',
  },
  {
    key: 'float',
    title: 'float',
    category: 'Type',
    syntax: 'float f = 5.5f;',
    description: 'Single-precision IEEE-754 floating-point number for decimals.',
    memoryNote: 'Occupies 4 bytes (32 bits).',
  },
  {
    key: 'double',
    title: 'double',
    category: 'Type',
    syntax: 'double d = 3.14159;',
    description: 'Double-precision IEEE-754 floating-point number.',
    memoryNote: 'Occupies 8 bytes (64 bits) for higher precision than float.',
  },
  {
    key: 'bool',
    title: 'bool',
    category: 'Type',
    syntax: 'bool ok = true;',
    description: 'Boolean type representing truth values (true = 1, false = 0).',
    memoryNote: 'Occupies 1 byte in C++ (and C99+ via <stdbool.h>).',
  },
  {
    key: 'short',
    title: 'short',
    category: 'Type',
    syntax: 'short s = 42;',
    description: 'Short signed integer type for smaller whole numbers.',
    memoryNote: 'Typically occupies 2 bytes (16 bits).',
  },
  {
    key: 'long',
    title: 'long',
    category: 'Type',
    syntax: 'long n = 100000L;',
    description: 'Extended signed integer type.',
    memoryNote: '4 bytes on Windows x64 (LLP64) or 8 bytes on Linux x86-64 (LP64); `long long` is 8 bytes.',
  },
  {
    key: 'unsigned',
    title: 'unsigned',
    category: 'Type',
    syntax: 'unsigned int count = 0;',
    description: 'Type modifier restricting an integer to non-negative values (0 and positive).',
    memoryNote: 'Uses the same byte size as the base type, doubling the positive maximum range.',
  },
  {
    key: 'signed',
    title: 'signed',
    category: 'Type',
    syntax: 'signed int delta = -5;',
    description: 'Type modifier explicitly allowing negative and positive values via two’s complement.',
  },
  {
    key: 'void',
    title: 'void',
    category: 'Type',
    syntax: 'void fn();  |  void *ptr;',
    description: 'Means "no value" for functions returning nothing, or an untyped raw pointer (`void *`).',
    memoryNote: 'A `void *` pointer itself still occupies 8 bytes on 64-bit targets.',
  },
  {
    key: 'size_t',
    title: 'size_t',
    category: 'Type',
    syntax: 'size_t n = sizeof(int);',
    description: 'Unsigned integer type guaranteed large enough to hold any object byte size.',
    memoryNote: '8 bytes on 64-bit systems; returned by `sizeof` and accepted by `malloc`.',
  },

  // Storage classes & qualifiers
  {
    key: 'const',
    title: 'const',
    category: 'Qualifier',
    syntax: 'const int x = 10;  |  const int *p;',
    description: 'Read-only qualifier preventing modification after initialization.',
    memoryNote: 'Position matters: `const int *p` locks `*p`; `int *const p` locks the pointer `p` itself.',
  },
  {
    key: 'static',
    title: 'static',
    category: 'Storage Class',
    syntax: 'static int count = 0;',
    description: 'Gives a variable permanent program lifetime and preserves its value across calls.',
    memoryNote: 'Stored in `.data` (if initialized) or `.bss` (if 0/uninitialized), NOT on the Stack.',
  },
  {
    key: 'auto',
    title: 'auto',
    category: 'Storage Class',
    syntax: 'auto int x = 5;',
    description: 'Default storage class for local variables (in C++11+, also deduces variable type).',
    memoryNote: 'Lives on the Stack only during its enclosing block/function; not auto-zeroed.',
  },
  {
    key: 'register',
    title: 'register',
    category: 'Storage Class',
    syntax: 'register int i;',
    description: 'Hints to the compiler to keep this variable in a fast CPU register instead of RAM.',
    memoryNote: 'In C, taking its `&` memory address is illegal because registers have no RAM address.',
  },
  {
    key: 'extern',
    title: 'extern',
    category: 'Storage Class',
    syntax: 'extern int sharedVar;',
    description: 'Declares a global variable defined in another scope/file without allocating new memory.',
  },
  {
    key: 'volatile',
    title: 'volatile',
    category: 'Qualifier',
    syntax: 'volatile int flag;',
    description: 'Tells the compiler not to optimize away reads/writes because hardware or threads may change it.',
  },
  {
    key: 'constexpr',
    title: 'constexpr',
    category: 'Qualifier',
    syntax: 'constexpr int MAX = 100;',
    description: 'C++ keyword specifying a value can be evaluated at compile time.',
  },
  {
    key: 'inline',
    title: 'inline',
    category: 'Keyword',
    syntax: 'inline int sq(int x) { return x * x; }',
    description: 'Suggests embedding a small function body directly at call sites instead of jumping to a frame.',
  },

  // Control flow & language keywords
  {
    key: 'if',
    title: 'if',
    category: 'Keyword',
    syntax: 'if (condition) { ... }',
    description: 'Conditional branch: runs the following block only when condition is non-zero (true).',
  },
  {
    key: 'else',
    title: 'else',
    category: 'Keyword',
    syntax: 'if (...) { ... } else { ... }',
    description: 'Fallback branch executed only when the preceding `if` condition evaluates to false (0).',
  },
  {
    key: 'for',
    title: 'for',
    category: 'Keyword',
    syntax: 'for (init; cond; step) { ... }',
    description: 'Loop executing initialization once, checking condition before each pass, and running step after each pass.',
    memoryNote: 'Loop counter declared inside `for (int i = ...)` lives in Stack scope for the loop.',
  },
  {
    key: 'while',
    title: 'while',
    category: 'Keyword',
    syntax: 'while (condition) { ... }',
    description: 'Pre-tested loop repeating as long as the condition remains non-zero (true).',
  },
  {
    key: 'do',
    title: 'do ... while',
    category: 'Keyword',
    syntax: 'do { ... } while (condition);',
    description: 'Post-tested loop that always executes its body at least once before checking condition.',
  },
  {
    key: 'switch',
    title: 'switch',
    category: 'Keyword',
    syntax: 'switch (expr) { case 1: ...; break; }',
    description: 'Multi-way branch jumping directly to matching constant `case` labels.',
  },
  {
    key: 'case',
    title: 'case',
    category: 'Keyword',
    syntax: 'case CONSTANT:',
    description: 'Branch target inside a `switch` statement matching a specific integer constant.',
  },
  {
    key: 'default',
    title: 'default',
    category: 'Keyword',
    syntax: 'default: ...',
    description: 'Fallback branch inside `switch` when no `case` constant matches.',
  },
  {
    key: 'break',
    title: 'break',
    category: 'Keyword',
    syntax: 'break;',
    description: 'Immediately exits the innermost `for`, `while`, `do-while`, or `switch` statement.',
  },
  {
    key: 'continue',
    title: 'continue',
    category: 'Keyword',
    syntax: 'continue;',
    description: 'Skips the rest of the current loop iteration and jumps to the next iteration check.',
  },
  {
    key: 'return',
    title: 'return',
    category: 'Keyword',
    syntax: 'return value;',
    description: 'Ends the current function, passes the optional return value back, and pops its Stack frame.',
    memoryNote: 'Frees all non-static local Stack variables in this function immediately.',
  },
  {
    key: 'struct',
    title: 'struct',
    category: 'Keyword',
    syntax: 'struct Point { int x; int y; };',
    description: 'Defines a composite type grouping fields sequentially in memory (members are public by default).',
    memoryNote: 'Fields sit contiguously inside one Stack, Heap, or Global block.',
  },
  {
    key: 'class',
    title: 'class',
    category: 'Keyword',
    syntax: 'class Box { public: int v; };',
    description: 'C++ blueprint bundling data fields with constructors, destructors, and member methods (private by default).',
    memoryNote: 'Instances hold their fields in Stack or Heap and invoke constructor/destructor automatically.',
  },
  {
    key: 'typedef',
    title: 'typedef',
    category: 'Keyword',
    syntax: 'typedef unsigned long ulong;',
    description: 'Defines a shorter or clearer alias name for an existing type.',
  },
  {
    key: 'enum',
    title: 'enum',
    category: 'Keyword',
    syntax: 'enum Color { RED, GREEN, BLUE };',
    description: 'Defines named integer constants starting at 0 by default.',
  },
  {
    key: 'union',
    title: 'union',
    category: 'Keyword',
    syntax: 'union Data { int i; float f; };',
    description: 'Special composite type where all members share the exact same memory address.',
  },
  {
    key: 'public',
    title: 'public',
    category: 'Keyword',
    syntax: 'public:',
    description: 'C++ access specifier allowing external code to read/call following members.',
  },
  {
    key: 'private',
    title: 'private',
    category: 'Keyword',
    syntax: 'private:',
    description: 'C++ access specifier restricting following members to inside the class.',
  },
  {
    key: 'protected',
    title: 'protected',
    category: 'Keyword',
    syntax: 'protected:',
    description: 'C++ access specifier allowing access only from the class and its derived subclasses.',
  },
  {
    key: 'using',
    title: 'using',
    category: 'Keyword',
    syntax: 'using namespace std;',
    description: 'Imports symbols from a C++ namespace or defines a type alias.',
  },
  {
    key: 'namespace',
    title: 'namespace',
    category: 'Keyword',
    syntax: 'namespace mylib { ... }',
    description: 'Groups C++ identifiers under a named scope to prevent name collisions.',
  },
  {
    key: 'sizeof',
    title: 'sizeof',
    category: 'Operator',
    syntax: 'sizeof(int)  |  sizeof(arr)',
    description: 'Compile-time operator returning the memory size in bytes of a type or expression.',
    memoryNote: 'Never modifies memory; `sizeof(pointer)` returns pointer size (8B), not target size.',
  },
  {
    key: 'new',
    title: 'new',
    category: 'Operator',
    syntax: 'int *p = new int(42);  |  new int[5]',
    description: 'C++ operator that allocates dynamic Heap memory and invokes the type constructor.',
    memoryNote: 'Allocated block stays alive on the Heap until `delete` / `delete[]` is called.',
  },
  {
    key: 'delete',
    title: 'delete',
    category: 'Operator',
    syntax: 'delete ptr;  |  delete[] arr;',
    description: 'C++ operator that invokes the destructor and returns Heap memory to the system.',
    memoryNote: 'After `delete`, any pointer still holding that address becomes a dangling pointer!',
  },
  {
    key: 'this',
    title: 'this',
    category: 'Keyword',
    syntax: 'this->field = value;',
    description: 'Implicit C++ pointer inside a non-static member method pointing to the current object instance.',
  },

  // Constants & predefined streams
  {
    key: 'NULL',
    title: 'NULL',
    category: 'Constant',
    syntax: 'int *p = NULL;',
    description: 'Null pointer macro representing address `0x0` (points nowhere safely).',
    memoryNote: 'Dereferencing a NULL pointer (`*p`) causes a segmentation fault / runtime error.',
  },
  {
    key: 'nullptr',
    title: 'nullptr',
    category: 'Constant',
    syntax: 'int *p = nullptr;',
    description: 'C++11 type-safe null pointer literal representing an empty pointer (`0x0`).',
    memoryNote: 'Dereferencing `nullptr` triggers a runtime error.',
  },
  {
    key: 'true',
    title: 'true',
    category: 'Constant',
    syntax: 'bool active = true;',
    description: 'Boolean truth literal stored in memory as `1`.',
  },
  {
    key: 'false',
    title: 'false',
    category: 'Constant',
    syntax: 'bool active = false;',
    description: 'Boolean false literal stored in memory as `0`.',
  },
  {
    key: 'EOF',
    title: 'EOF',
    category: 'Constant',
    syntax: 'while (ch != EOF)',
    description: 'End-Of-File constant from `<stdio.h>` (usually `-1`).',
  },
  {
    key: 'INT_MAX',
    title: 'INT_MAX',
    category: 'Constant',
    syntax: 'int max = INT_MAX;',
    description: 'Maximum signed 32-bit `int` value (`2,147,483,647`) from `<limits.h>`.',
  },
  {
    key: 'INT_MIN',
    title: 'INT_MIN',
    category: 'Constant',
    syntax: 'int min = INT_MIN;',
    description: 'Minimum signed 32-bit `int` value (`-2,147,483,648`) from `<limits.h>`.',
  },
  {
    key: 'std',
    title: 'std',
    category: 'Keyword',
    syntax: 'std::cout << x << std::endl;',
    description: 'The C++ Standard Library namespace containing I/O streams, containers, and utilities.',
  },
  {
    key: 'cout',
    title: 'cout (std::cout)',
    category: 'Stream',
    syntax: 'std::cout << value << std::endl;',
    description: 'Standard C++ character output stream writing text to the Terminal.',
  },
  {
    key: 'std::cout',
    title: 'std::cout',
    category: 'Stream',
    syntax: 'std::cout << value << std::endl;',
    description: 'Standard C++ character output stream object from `<iostream>`.',
  },
  {
    key: 'cin',
    title: 'cin (std::cin)',
    category: 'Stream',
    syntax: 'std::cin >> x;',
    description: 'Standard C++ input stream reading formatted values into variables.',
  },
  {
    key: 'std::cin',
    title: 'std::cin',
    category: 'Stream',
    syntax: 'std::cin >> x;',
    description: 'Standard C++ character input stream object from `<iostream>`.',
  },
  {
    key: 'endl',
    title: 'endl (std::endl)',
    category: 'Stream',
    syntax: 'std::cout << x << std::endl;',
    description: 'Inserts a newline (`\\n`) into the output stream and flushes the output buffer.',
  },
  {
    key: 'std::endl',
    title: 'std::endl',
    category: 'Stream',
    syntax: 'std::cout << x << std::endl;',
    description: 'Inserts a newline (`\\n`) and flushes `std::cout`.',
  },
  {
    key: 'stdout',
    title: 'stdout',
    category: 'Stream',
    syntax: 'fprintf(stdout, "hi\\n");',
    description: 'Standard C output stream (`FILE *`) connected to the terminal.',
  },
  {
    key: 'stdin',
    title: 'stdin',
    category: 'Stream',
    syntax: 'fgets(buf, sizeof(buf), stdin);',
    description: 'Standard C input stream (`FILE *`) connected to keyboard input.',
  },
  {
    key: 'stderr',
    title: 'stderr',
    category: 'Stream',
    syntax: 'fprintf(stderr, "error\\n");',
    description: 'Unbuffered C standard error output stream (`FILE *`).',
  },

  // Standard library functions
  {
    key: 'printf',
    title: 'printf()',
    category: 'Function',
    syntax: 'int printf(const char *format, ...);',
    returnType: 'int',
    paramTypes: 'const char *format, ... (variadic arguments)',
    description: 'Prints formatted values to stdout (%d int, %c char, %f float, %s string, %p address).',
    summaryLines: [
      'Reads the format string and substitutes each % specifier with values from the remaining arguments.',
      'Writes the formatted text directly to the standard output stream (Terminal).',
      'Returns an int containing the total number of characters printed (or negative on error).',
    ],
  },
  {
    key: 'scanf',
    title: 'scanf()',
    category: 'Function',
    syntax: 'int scanf(const char *format, ...);',
    returnType: 'int',
    paramTypes: 'const char *format, ... (target pointer addresses)',
    description: 'Reads formatted input from stdin directly into variable memory addresses (&x).',
    summaryLines: [
      'Parses typed input from stdin according to format specifiers like %d, %f, or %s.',
      'Writes the parsed values straight into caller variables via their passed memory addresses (&x).',
      'Returns an int equal to the count of input items successfully matched and assigned.',
    ],
  },
  {
    key: 'puts',
    title: 'puts()',
    category: 'Function',
    syntax: 'int puts(const char *str);',
    returnType: 'int',
    paramTypes: 'const char *str',
    description: 'Writes a C string followed by a newline to stdout.',
    summaryLines: [
      'Reads characters sequentially from str until reaching the terminating \\0 byte.',
      'Prints the string to stdout and appends a newline automatically.',
      'Returns a non-negative int on success, or EOF on write failure.',
    ],
  },
  {
    key: 'malloc',
    title: 'malloc()',
    category: 'Function',
    syntax: 'void *malloc(size_t bytes);',
    returnType: 'void *',
    paramTypes: 'size_t bytes',
    description: 'Allocates bytes of uninitialized memory on the Heap and returns its address (or NULL).',
    memoryNote: 'Heap grows upward; memory stays allocated until free(p) is called.',
    summaryLines: [
      'Requests a contiguous block of `bytes` uninitialized bytes from the dynamic Heap.',
      'Memory stays alive across function calls until you explicitly release it with free().',
      'Returns a generic `void *` pointer to the start of the block (or NULL if allocation fails).',
    ],
  },
  {
    key: 'calloc',
    title: 'calloc()',
    category: 'Function',
    syntax: 'void *calloc(size_t count, size_t elem_size);',
    returnType: 'void *',
    paramTypes: 'size_t count, size_t elem_size',
    description: 'Allocates count * elem_size bytes on the Heap and initializes every byte to zero.',
    memoryNote: 'Safer than malloc when you want clean zeroed array elements on the Heap.',
    summaryLines: [
      'Allocates space for an array of `count` elements of `elem_size` bytes each on the Heap.',
      'Automatically clears every allocated byte to 0 before returning.',
      'Returns a `void *` pointer to the zeroed Heap block (or NULL on failure).',
    ],
  },
  {
    key: 'realloc',
    title: 'realloc()',
    category: 'Function',
    syntax: 'void *realloc(void *ptr, size_t new_bytes);',
    returnType: 'void *',
    paramTypes: 'void *ptr, size_t new_bytes',
    description: 'Resizes an existing Heap allocation while preserving stored bytes up to the smaller size.',
    summaryLines: [
      'Changes the size of an existing Heap block pointed to by `ptr` to `new_bytes`.',
      'Preserves existing bytes (and moves the block to a new Heap address if needed).',
      'Returns a `void *` pointer to the resized Heap block (or NULL if it fails).',
    ],
  },
  {
    key: 'free',
    title: 'free()',
    category: 'Function',
    syntax: 'void free(void *ptr);',
    returnType: 'void',
    paramTypes: 'void *ptr',
    description: 'Releases previously allocated Heap memory back to the allocator.',
    memoryNote: 'Calling free() twice or using ptr afterward is undefined behavior (dangling pointer / double free).',
    summaryLines: [
      'Returns the Heap memory block starting at `ptr` back to the allocator.',
      'Leaves `ptr` itself on the Stack as a dangling pointer unless you set `ptr = NULL`.',
      'Returns nothing (`void`).',
    ],
  },
  {
    key: 'strlen',
    title: 'strlen()',
    category: 'Function',
    syntax: 'size_t strlen(const char *str);',
    returnType: 'size_t',
    paramTypes: 'const char *str',
    description: 'Counts characters in a C string up to (excluding) the \\0 null terminator.',
    summaryLines: [
      'Walks byte-by-byte starting at `str` until it encounters the `\\0` null terminator.',
      'Does not count the `\\0` byte itself and does not modify the string.',
      'Returns the character length as an unsigned `size_t`.',
    ],
  },
  {
    key: 'strcpy',
    title: 'strcpy()',
    category: 'Function',
    syntax: 'char *strcpy(char *dest, const char *src);',
    returnType: 'char *',
    paramTypes: 'char *dest, const char *src',
    description: 'Copies characters including the terminating \\0 from src to dest.',
    summaryLines: [
      'Copies each character from `src` into `dest`, including the final `\\0` terminator.',
      'Assumes `dest` has enough allocated space to hold the full string.',
      'Returns the `char *` destination pointer `dest`.',
    ],
  },
  {
    key: 'strcmp',
    title: 'strcmp()',
    category: 'Function',
    syntax: 'int strcmp(const char *a, const char *b);',
    returnType: 'int',
    paramTypes: 'const char *a, const char *b',
    description: 'Compares two C strings byte-by-byte; returns 0 when identical.',
    summaryLines: [
      'Compares characters of `a` and `b` sequentially until they differ or hit `\\0`.',
      'Does not modify either string in memory.',
      'Returns `0` if equal, `< 0` if `a < b`, or `> 0` if `a > b` (`int`).',
    ],
  },
  {
    key: 'memcpy',
    title: 'memcpy()',
    category: 'Function',
    syntax: 'void *memcpy(void *dest, const void *src, size_t n_bytes);',
    returnType: 'void *',
    paramTypes: 'void *dest, const void *src, size_t n_bytes',
    description: 'Copies n_bytes raw bytes from src address to dest address.',
    summaryLines: [
      'Copies `n_bytes` raw bytes directly from memory at `src` into `dest`.',
      'Requires non-overlapping memory regions between source and destination.',
      'Returns the `void *` pointer to `dest`.',
    ],
  },
  {
    key: 'memset',
    title: 'memset()',
    category: 'Function',
    syntax: 'void *memset(void *ptr, int value, size_t n_bytes);',
    returnType: 'void *',
    paramTypes: 'void *ptr, int value, size_t n_bytes',
    description: 'Fills n_bytes starting at ptr with a repeated byte value.',
    summaryLines: [
      'Writes the byte `(unsigned char)value` repeatedly across `n_bytes` starting at `ptr`.',
      'Commonly used to zero out arrays or structs quickly in memory.',
      'Returns the `void *` pointer `ptr`.',
    ],
  },

  // Preprocessor & headers
  {
    key: '#include',
    title: '#include',
    category: 'Preprocessor',
    syntax: '#include <stdio.h>',
    description: 'Preprocessor directive that pastes header declarations into your file before compilation.',
  },
  {
    key: '#define',
    title: '#define',
    category: 'Preprocessor',
    syntax: '#define SIZE 10',
    description: 'Defines a preprocessor macro: replaces `NAME` with its value before compiling (uses 0 RAM itself).',
  },
  {
    key: '#ifdef',
    title: '#ifdef',
    category: 'Preprocessor',
    syntax: '#ifdef DEBUG',
    description: 'Conditional compilation directive: includes code block only if the macro is defined.',
  },
  {
    key: '#ifndef',
    title: '#ifndef',
    category: 'Preprocessor',
    syntax: '#ifndef HEADER_H',
    description: 'Conditional compilation directive: includes code block only if the macro is NOT defined.',
  },
  {
    key: '#endif',
    title: '#endif',
    category: 'Preprocessor',
    syntax: '#endif',
    description: 'Closes an `#ifdef`, `#ifndef`, or `#if` preprocessor block.',
  },
  {
    key: 'stdio.h',
    title: '<stdio.h>',
    category: 'Header',
    syntax: '#include <stdio.h>',
    description: 'C Standard Input/Output header (`printf`, `scanf`, `puts`, `stdout`, `NULL`, `EOF`).',
  },
  {
    key: 'stdlib.h',
    title: '<stdlib.h>',
    category: 'Header',
    syntax: '#include <stdlib.h>',
    description: 'C Standard Library header for dynamic Heap memory (`malloc`, `calloc`, `realloc`, `free`, `NULL`).',
  },
  {
    key: 'string.h',
    title: '<string.h>',
    category: 'Header',
    syntax: '#include <string.h>',
    description: 'C string and raw memory functions (`strlen`, `strcpy`, `strcmp`, `memcpy`, `memset`).',
  },
  {
    key: 'stdbool.h',
    title: '<stdbool.h>',
    category: 'Header',
    syntax: '#include <stdbool.h>',
    description: 'Defines `bool`, `true`, and `false` for C programs.',
  },
  {
    key: 'limits.h',
    title: '<limits.h>',
    category: 'Header',
    syntax: '#include <limits.h>',
    description: 'Defines architecture integer bounds like `INT_MAX` and `INT_MIN`.',
  },
  {
    key: 'iostream',
    title: '<iostream>',
    category: 'Header',
    syntax: '#include <iostream>',
    description: 'C++ Input/Output stream header providing `std::cout`, `std::cin`, and `std::endl`.',
  },
  {
    key: 'cstdlib',
    title: '<cstdlib>',
    category: 'Header',
    syntax: '#include <cstdlib>',
    description: 'C++ wrapper header for `malloc`, `calloc`, `realloc`, `free`, and `NULL`.',
  },

  // Operators & punctuation
  {
    key: '&',
    title: '& (Address-of / Reference / Bitwise AND)',
    category: 'Operator',
    syntax: 'int *p = &x;  |  void fn(int &ref)',
    description:
      'In an expression (`&x`), gets the memory address of `x`. In a C++ parameter (`int &r`), creates a direct alias to the caller’s variable.',
    memoryNote: 'Allows pointers to store locations or functions to edit caller memory directly.',
  },
  {
    key: '*',
    title: '* (Pointer / Dereference / Multiply)',
    category: 'Operator',
    syntax: 'int *p;  |  *p = 50;  |  a * b',
    description:
      'In a declaration (`int *p`), declares a pointer storing a memory address. On an existing pointer (`*p`), dereferences it to read/write the target memory. Between values (`a * b`), multiplies.',
    memoryNote: 'Dereferencing checks that the pointer is valid (not NULL, uninitialized, or freed).',
  },
  {
    key: '->',
    title: '-> (Member Access via Pointer)',
    category: 'Operator',
    syntax: 'ptr->field',
    description: 'Dereferences a struct/class pointer and accesses one of its member fields (same as `(*ptr).field`).',
  },
  {
    key: '.',
    title: '. (Member Access)',
    category: 'Operator',
    syntax: 'obj.field',
    description: 'Accesses a field or method directly inside a struct or class variable.',
  },
  {
    key: '::',
    title: ':: (Scope Resolution)',
    category: 'Operator',
    syntax: 'std::cout  |  Box::Box()',
    description: 'Looks up an identifier inside a C++ namespace or class scope.',
  },
  {
    key: '=',
    title: '= (Assignment)',
    category: 'Operator',
    syntax: 'x = expr;',
    description: 'Evaluates the right-hand side and writes the result into the left-hand memory block.',
  },
  {
    key: '==',
    title: '== (Equality Comparison)',
    category: 'Operator',
    syntax: 'if (a == b)',
    description: 'Compares two values; evaluates to `1` (true) if equal, `0` (false) otherwise (does NOT modify memory).',
  },
  {
    key: '!=',
    title: '!= (Not Equal)',
    category: 'Operator',
    syntax: 'if (p != NULL)',
    description: 'Compares two values; evaluates to `1` (true) when they differ.',
  },
  {
    key: '+',
    title: '+ (Addition / Pointer Arithmetic)',
    category: 'Operator',
    syntax: 'a + b  |  ptr + 1',
    description: 'Adds two numbers, OR with a pointer (`ptr + 1`), steps forward by `1 * sizeof(*ptr)` bytes.',
  },
  {
    key: '-',
    title: '- (Subtraction / Pointer Offset)',
    category: 'Operator',
    syntax: 'a - b  |  -x',
    description: 'Subtracts two numbers, negates a value, or steps a pointer backward.',
  },
  {
    key: '/',
    title: '/ (Division)',
    category: 'Operator',
    syntax: 'a / b',
    description: 'Divides two numbers (integer division truncates decimals; dividing by 0 triggers a runtime fault).',
  },
  {
    key: '%',
    title: '% (Modulo Remainder)',
    category: 'Operator',
    syntax: 'a % b',
    description: 'Computes the remainder after integer division.',
  },
  {
    key: '++',
    title: '++ (Increment)',
    category: 'Operator',
    syntax: 'i++  |  ++i  |  p++',
    description: 'Adds `1` to a number (or advances a pointer by one element) and stores the new value.',
  },
  {
    key: '--',
    title: '-- (Decrement)',
    category: 'Operator',
    syntax: 'i--  |  --i',
    description: 'Subtracts `1` from a number (or moves a pointer back one element) and stores the new value.',
  },
  {
    key: '+=',
    title: '+= (Add & Assign)',
    category: 'Operator',
    syntax: 'x += 5;',
    description: 'Reads `x`, adds the right-hand value, and stores the sum back into `x`.',
  },
  {
    key: '-=',
    title: '-= (Subtract & Assign)',
    category: 'Operator',
    syntax: 'x -= 5;',
    description: 'Reads `x`, subtracts the right-hand value, and writes the result back into `x`.',
  },
  {
    key: '*=',
    title: '*= (Multiply & Assign)',
    category: 'Operator',
    syntax: 'x *= 2;',
    description: 'Multiplies `x` by the right-hand value and stores the result back into `x`.',
  },
  {
    key: '/=',
    title: '/= (Divide & Assign)',
    category: 'Operator',
    syntax: 'x /= 2;',
    description: 'Divides `x` by the right-hand value and stores the result back into `x`.',
  },
  {
    key: '%=',
    title: '%= (Modulo & Assign)',
    category: 'Operator',
    syntax: 'x %= 2;',
    description: 'Computes `x % rhs` and updates `x` in memory.',
  },
  {
    key: '<<',
    title: '<< (Stream Output / Left Shift)',
    category: 'Operator',
    syntax: 'std::cout << x  |  1 << 3',
    description: 'Sends data to an output stream like `std::cout`, or shifts bits left on integers.',
  },
  {
    key: '>>',
    title: '>> (Stream Input / Right Shift)',
    category: 'Operator',
    syntax: 'std::cin >> x  |  n >> 1',
    description: 'Extracts input from `std::cin` into a variable, or shifts bits right on integers.',
  },
  {
    key: '&&',
    title: '&& (Logical AND)',
    category: 'Operator',
    syntax: 'if (p != NULL && *p > 0)',
    description: 'True only if BOTH sides are non-zero; short-circuits (skips right side if left is false).',
  },
  {
    key: '||',
    title: '|| (Logical OR)',
    category: 'Operator',
    syntax: 'if (a < 0 || b < 0)',
    description: 'True if EITHER side is non-zero; short-circuits if the left side is already true.',
  },
  {
    key: '!',
    title: '! (Logical NOT)',
    category: 'Operator',
    syntax: 'if (!ok)',
    description: 'Inverts truth value: turns `0` into `1` and any non-zero value into `0`.',
  },
  {
    key: '<',
    title: '< (Less Than / Header Angle Bracket)',
    category: 'Operator',
    syntax: 'a < b  |  #include <stdio.h>',
    description: 'Compares if left value is smaller than right value, or opens a standard `#include` header.',
  },
  {
    key: '>',
    title: '> (Greater Than / Header Close)',
    category: 'Operator',
    syntax: 'a > b  |  #include <stdio.h>',
    description: 'Compares if left value is greater than right value, or closes an `#include` header.',
  },
  {
    key: '<=',
    title: '<= (Less Than or Equal)',
    category: 'Operator',
    syntax: 'a <= b',
    description: 'Evaluates to `1` if left operand is less than or equal to right operand.',
  },
  {
    key: '>=',
    title: '>= (Greater Than or Equal)',
    category: 'Operator',
    syntax: 'a >= b',
    description: 'Evaluates to `1` if left operand is greater than or equal to right operand.',
  },
  {
    key: '[',
    title: '[ ] (Array Size / Subscript)',
    category: 'Punctuation',
    syntax: 'int arr[4];  |  arr[2] = 99;',
    description:
      'Declares a contiguous block of N elements (`int arr[4]`), or computes element address `base + index * sizeof(elem)`.',
    memoryNote: 'Out-of-bounds indexing accesses memory outside the array and triggers a safety error.',
  },
  {
    key: ']',
    title: '[ ] (Array Size / Subscript)',
    category: 'Punctuation',
    syntax: 'int arr[4];  |  arr[2] = 99;',
    description: 'Closes an array declaration size or index subscript (`base + index * sizeof(elem)`).',
  },
  {
    key: '{',
    title: '{ } (Scope / Block Delimiter)',
    category: 'Punctuation',
    syntax: '{ int local = 5; }',
    description: 'Starts a lexical scope or function body. Local `auto` variables declared inside live on Stack until `}`.',
  },
  {
    key: '}',
    title: '{ } (Scope / Block Delimiter)',
    category: 'Punctuation',
    syntax: '{ ... }',
    description: 'Ends a scope or function body: local automatic Stack variables inside are released/popped here.',
  },
  {
    key: '(',
    title: '( ) (Call / Grouping / Cast)',
    category: 'Punctuation',
    syntax: 'fn(args)  |  (int *)malloc(...)',
    description: 'Wraps function parameters/arguments, condition expressions, operator grouping, or type casts.',
  },
  {
    key: ')',
    title: '( ) (Call / Grouping / Cast)',
    category: 'Punctuation',
    syntax: 'fn(args)  |  (int *)malloc(...)',
    description: 'Closes a parameter list, function call, condition, or type cast.',
  },
  {
    key: ';',
    title: '; (Statement Terminator)',
    category: 'Punctuation',
    syntax: 'int a = 10;',
    description: 'Marks the end of a C/C++ declaration or statement.',
  },
  {
    key: ',',
    title: ', (Separator)',
    category: 'Punctuation',
    syntax: 'add(a, b)  |  int x = 1, y = 2;',
    description: 'Separates function parameters, arguments, or multiple declarations on one line.',
  },
];

export const BUILTIN_SYNTAX_DB = new Map<string, SyntaxHoverEntry>(
  BUILTIN_SYNTAX_LIST.map((entry) => [entry.key, entry])
);

// ============================================================================
// 2. IndexedDB + Hot In-Memory Cache (Updated live as user types)
// ============================================================================

const DB_NAME = 'codelenzs_hover_db';
const DB_VERSION = 1;
const STORE_SYNTAX = 'syntax_entries';
const STORE_USER = 'user_symbols';

interface PersistedUserSymbolRecord {
  key: string; // `${language}:${kind}:${name}:${line}`
  name: string;
  kind: 'variable' | 'function' | 'struct' | 'field' | 'macro';
  language: LanguageMode;
  line: number;
  payload: unknown;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let lastSuccessfulIndex: UserSymbolIndex | null = null;
const codeCache = new Map<string, UserSymbolIndex>();
let pendingDbPersistTimer: number | null = null;

function openHoverIDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SYNTAX)) {
          db.createObjectStore(STORE_SYNTAX, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_USER)) {
          db.createObjectStore(STORE_USER, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function initHoverDatabase(): Promise<void> {
  const db = await openHoverIDB();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_SYNTAX, 'readwrite');
    const store = tx.objectStore(STORE_SYNTAX);
    for (const entry of BUILTIN_SYNTAX_LIST) {
      store.put(entry);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function schedulePersistUserSymbols(index: UserSymbolIndex): void {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;
  if (pendingDbPersistTimer !== null) {
    window.clearTimeout(pendingDbPersistTimer);
  }
  pendingDbPersistTimer = window.setTimeout(async () => {
    pendingDbPersistTimer = null;
    const db = await openHoverIDB();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_USER, 'readwrite');
      const store = tx.objectStore(STORE_USER);
      store.clear();

      for (const [name, metas] of index.varsByName.entries()) {
        for (const m of metas) {
          const rec: PersistedUserSymbolRecord = {
            key: `${index.language}:var:${name}:${m.line}`,
            name,
            kind: 'variable',
            language: index.language,
            line: m.line,
            payload: m,
            updatedAt: index.updatedAt,
          };
          store.put(rec);
        }
      }
      for (const [name, fn] of index.funcsByName.entries()) {
        const rec: PersistedUserSymbolRecord = {
          key: `${index.language}:fn:${name}:${fn.line}`,
          name,
          kind: 'function',
          language: index.language,
          line: fn.line,
          payload: fn,
          updatedAt: index.updatedAt,
        };
        store.put(rec);
      }
      for (const [name, st] of index.structsByName.entries()) {
        const rec: PersistedUserSymbolRecord = {
          key: `${index.language}:struct:${name}:${st.line}`,
          name,
          kind: 'struct',
          language: index.language,
          line: st.line,
          payload: st,
          updatedAt: index.updatedAt,
        };
        store.put(rec);
      }
      for (const [name, mac] of index.macrosByName.entries()) {
        const rec: PersistedUserSymbolRecord = {
          key: `${index.language}:macro:${name}:${mac.line}`,
          name,
          kind: 'macro',
          language: index.language,
          line: mac.line,
          payload: mac,
          updatedAt: index.updatedAt,
        };
        store.put(rec);
      }
    } catch {
      // Non-fatal
    }
  }, 40);
}

// Fast fallback scanner when the user is mid-statement (incomplete line)
function scanFallbackSymbols(
  code: string,
  index: UserSymbolIndex
): void {
  const lines = code.split('\n');
  const pushVar = (meta: AstDeclMeta) => {
    const list = index.varsByName.get(meta.name) ?? [];
    if (!list.some((existing) => existing.name === meta.name && existing.line === meta.line)) {
      list.push(meta);
      index.varsByName.set(meta.name, list);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const raw = lines[i].replace(/\/\/.*$/, '').trim();
    if (!raw) continue;

    // #define MACRO value
    const macroMatch = raw.match(/^#\s*define\s+([A-Za-z_]\w*)(?:\s+(.*))?$/);
    if (macroMatch) {
      const mName = macroMatch[1];
      if (!index.macrosByName.has(mName)) {
        index.macrosByName.set(mName, {
          name: mName,
          value: (macroMatch[2] ?? '').trim() || '(defined)',
          line: lineNum,
        });
      }
      continue;
    }

    // Simple partial variable declarations (e.g. `const int a = 10` without `;` yet)
    const declMatch = raw.match(
      /^(?:(const|static|auto|register|extern)\s+)*(unsigned\s+|signed\s+)?(int|char|float|double|bool|short|long(?:\s+long)?|size_t|void)\s*((?:\*\s*(?:const\s*)?)*|&\s*)([A-Za-z_]\w*)(?:\s*\[(\d*)\])?(?:\s*=\s*(.+))?;?$/
    );
    if (declMatch) {
      const qual = declMatch[1] as TypeSpec['storageClass'] | 'const' | undefined;
      const isUnsigned = Boolean(declMatch[2]?.includes('unsigned'));
      const base = declMatch[3];
      const ptrText = declMatch[4] ?? '';
      const name = declMatch[5];
      const arrLen = declMatch[6] ? Number(declMatch[6]) : undefined;
      const hasInit = Boolean(declMatch[7]);
      const pointerMatches = Array.from(ptrText.matchAll(/\*\s*(const)?/g));
      const pointerLevels = pointerMatches.map((m) => ({ isConst: Boolean(m[1]) }));
      const isRef = ptrText.includes('&');
      const isInsideFn = lines.slice(0, i).some((l) => /\)\s*\{/.test(l));

      pushVar({
        name,
        type: {
          base,
          isUnsigned,
          isConst: qual === 'const' || raw.startsWith('const '),
          storageClass: qual && qual !== 'const' ? qual : undefined,
          pointerDepth: pointerLevels.length,
          pointerLevels,
          isReference: isRef,
          arrayDims: arrLen ? [arrLen] : [],
        },
        hasInit,
        isGlobal: !isInsideFn,
        line: lineNum,
      });
    }

    // Fallback partial function declaration header (e.g. `int add(int a, int b) {`)
    const fnMatch = raw.match(
      /^(?:inline\s+|static\s+)?((?:unsigned\s+|signed\s+|const\s+|struct\s+|class\s+)*(?:int|char|float|double|bool|short|long(?:\s+long)?|size_t|void|[A-Za-z_]\w*)(?:\s*\*)*)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{?;?$/
    );
    if (fnMatch && !['if', 'for', 'while', 'switch'].includes(fnMatch[2])) {
      const retType = fnMatch[1].trim();
      const fnName = fnMatch[2];
      if (!index.funcsByName.has(fnName)) {
        const rawParams = fnMatch[3]
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s && s !== 'void');
        const parsedParams = rawParams.map((pStr, idx) => {
          const isRef = pStr.includes('&');
          const isPtr = pStr.includes('*');
          const tokens = pStr.split(/\s+/);
          const pName = tokens[tokens.length - 1].replace(/^[*&]+/, '') || `arg${idx + 1}`;
          const pType = pStr.replace(new RegExp(`${pName}$`), '').trim() || pStr;
          return {
            name: pName,
            type: pType,
            passingMode: (isRef ? 'reference' : isPtr ? 'pointer' : 'value') as
              | 'value'
              | 'reference'
              | 'pointer',
          };
        });
        const paramDesc =
          parsedParams.length > 0
            ? parsedParams.map((p) => `${p.type} ${p.name}`).join(', ')
            : 'none (void)';
        index.funcsByName.set(fnName, {
          name: fnName,
          returnType: retType,
          params: parsedParams,
          line: lineNum,
          textAddress: formatAddress(0x00401000 + index.funcsByName.size * 0x40),
          description: `User-defined function returning ${retType}, stored in .text.`,
          summaryLines: [
            fnName === 'main'
              ? 'Program entry point where C/C++ execution begins inside its own Stack frame.'
              : `Executes the instructions inside ${fnName}() whenever called.`,
            `Accepts parameter(s): ${paramDesc}.`,
            retType === 'void'
              ? 'Returns nothing (void) and cleans up its Stack frame on completion.'
              : `Returns a value of type ${retType} back to the caller.`,
          ],
        });
      }
    }
  }
}

function summarizeFunctionDecl(
  fn: FunctionDecl,
  params: { name: string; type: string; passingMode: 'value' | 'reference' | 'pointer' }[],
  retStr: string
): string[] {
  let hasRecursion = false;
  let hasLoop = false;
  let hasBranch = false;
  let hasHeapAlloc = false;
  let hasHeapFree = false;
  let hasIo = false;
  let localCount = 0;
  const calledFns = new Set<string>();
  const mutatedVars = new Set<string>();
  let returnExprSummary = '';

  const walkExpr = (ex: unknown) => {
    if (!ex || typeof ex !== 'object') return;
    const e = ex as Record<string, unknown>;
    if (e.kind === 'CallExpr') {
      const callee = String(e.callee ?? '');
      if (callee === fn.name) hasRecursion = true;
      else if (callee === 'malloc' || callee === 'calloc' || callee === 'realloc') hasHeapAlloc = true;
      else if (callee === 'free') hasHeapFree = true;
      else if (callee === 'printf' || callee === 'puts' || callee === 'scanf') hasIo = true;
      else if (callee) calledFns.add(`${callee}()`);
      if (Array.isArray(e.args)) e.args.forEach(walkExpr);
    } else if (e.kind === 'NewExpr') {
      hasHeapAlloc = true;
    } else if (e.kind === 'DeleteExpr') {
      hasHeapFree = true;
    } else if (e.kind === 'CoutChain') {
      hasIo = true;
    } else if (e.kind === 'AssignExpr') {
      const tgt = e.target as Record<string, unknown> | undefined;
      if (tgt?.kind === 'Ident') mutatedVars.add(String(tgt.name));
      else if (tgt?.kind === 'UnaryExpr') {
        const op = (tgt.operand as Record<string, unknown> | undefined);
        if (op?.kind === 'Ident') mutatedVars.add(`*${String(op.name)}`);
      }
      walkExpr(e.value);
    } else {
      Object.values(e).forEach((v) => {
        if (Array.isArray(v)) v.forEach(walkExpr);
        else if (v && typeof v === 'object') walkExpr(v);
      });
    }
  };

  const walkStmt = (s: Stmt) => {
    if (s.kind === 'BlockStmt') {
      s.statements.forEach(walkStmt);
    } else if (s.kind === 'VarDeclStmt') {
      localCount++;
      if (s.init) walkExpr(s.init);
    } else if (s.kind === 'ExprStmt') {
      walkExpr(s.expr);
    } else if (s.kind === 'IfStmt') {
      hasBranch = true;
      walkExpr(s.condition);
      walkStmt(s.thenBranch);
      if (s.elseBranch) walkStmt(s.elseBranch);
    } else if (s.kind === 'WhileStmt' || s.kind === 'DoWhileStmt') {
      hasLoop = true;
      walkExpr(s.condition);
      walkStmt(s.body);
    } else if (s.kind === 'ForStmt') {
      hasLoop = true;
      if (s.init) walkStmt(s.init);
      if (s.condition) walkExpr(s.condition);
      if (s.update) walkExpr(s.update);
      walkStmt(s.body);
    } else if (s.kind === 'ReturnStmt') {
      if (s.value) {
        const rv = s.value as unknown as Record<string, unknown>;
        if (rv.kind === 'Ident') returnExprSummary = String(rv.name);
        else if (rv.kind === 'NumberLiteral') returnExprSummary = String(rv.value);
        walkExpr(s.value);
      }
    }
  };

  walkStmt(fn.body);

  // Line 1: What the function body actually does
  const actions: string[] = [];
  if (hasRecursion) actions.push(`calls itself recursively`);
  if (hasLoop) actions.push(`loops iteratively`);
  if (hasBranch) actions.push(`branches conditionally`);
  if (hasHeapAlloc) actions.push(`allocates Heap memory`);
  if (hasHeapFree) actions.push(`frees Heap memory`);
  if (hasIo) actions.push(`prints/reads console I/O`);
  if (calledFns.size > 0) actions.push(`calls ${Array.from(calledFns).slice(0, 2).join(', ')}`);
  if (mutatedVars.size > 0) actions.push(`updates ${Array.from(mutatedVars).slice(0, 2).join(', ')}`);

  let line1: string;
  if (fn.name === 'main') {
    line1 =
      actions.length > 0
        ? `Program entry point: creates ${localCount} local variable(s) on Stack and ${actions.join(', ')}.`
        : `Program entry point where execution begins in its initial Stack frame.`;
  } else if (actions.length > 0) {
    line1 = `Creates ${localCount} local variable(s) on Stack and ${actions.join(', ')}.`;
  } else {
    line1 = `Runs its body sequentially inside an isolated Stack frame (${localCount} local variable(s)).`;
  }

  // Line 2: Parameter types & passing behavior
  const line2 =
    params.length === 0
      ? `Takes no parameters (void).`
      : `Receives ${params
          .map(
            (p) =>
              `${p.type} ${p.name} (${
                p.passingMode === 'reference'
                  ? 'alias &'
                  : p.passingMode === 'pointer'
                    ? 'pointer *'
                    : 'copy'
              })`
          )
          .join(', ')}.`;

  // Line 3: Return type & Stack frame cleanup
  const line3 =
    retStr === 'void'
      ? `Returns nothing (void) and automatically pops its Stack frame when finished.`
      : `Returns ${returnExprSummary ? `\`${returnExprSummary}\` as ` : 'a value of type '}${retStr} and pops its Stack frame on return.`;

  return [line1, line2, line3];
}

export function syncCodeToHoverDatabase(
  code: string,
  language: LanguageMode
): UserSymbolIndex {
  const cacheKey = `${language}::${code}`;
  const existing = codeCache.get(cacheKey);
  if (existing) return existing;

  const index: UserSymbolIndex = {
    codeHash: cacheKey,
    language,
    updatedAt: Date.now(),
    varsByName: new Map(),
    funcsByName: new Map(),
    structsByName: new Map(),
    fieldsByName: new Map(),
    macrosByName: new Map(),
    functionRanges: [],
  };

  // Extract macros directly
  const rawLines = code.split('\n');
  rawLines.forEach((ln, idx) => {
    const m = ln.trim().match(/^#\s*define\s+([A-Za-z_]\w*)(?:\s+([^/]+))?/);
    if (m) {
      index.macrosByName.set(m[1], {
        name: m[1],
        value: (m[2] ?? '').trim() || '(defined)',
        line: idx + 1,
      });
    }
  });

  const addVar = (meta: AstDeclMeta) => {
    const list = index.varsByName.get(meta.name) ?? [];
    list.push(meta);
    index.varsByName.set(meta.name, list);
  };

  let parsedCleanly = false;
  try {
    const ast = parseProgram(code);
    parsedCleanly = true;

    let fnIdx = 0;
    const visitStmt = (s: Stmt, scopeFunction?: string) => {
      if (s.kind === 'BlockStmt') {
        s.statements.forEach((sub) => visitStmt(sub, scopeFunction));
      } else if (s.kind === 'VarDeclStmt') {
        addVar({
          name: s.name,
          type: s.type,
          hasInit: Boolean(s.init || (s.constructorArgs && s.constructorArgs.length > 0)),
          isGlobal: Boolean(s.isGlobal),
          line: s.loc.line,
          scopeFunction,
        });
      } else if (s.kind === 'IfStmt') {
        visitStmt(s.thenBranch, scopeFunction);
        if (s.elseBranch) visitStmt(s.elseBranch, scopeFunction);
      } else if (s.kind === 'WhileStmt' || s.kind === 'DoWhileStmt') {
        visitStmt(s.body, scopeFunction);
      } else if (s.kind === 'ForStmt') {
        if (s.init && s.init.kind === 'VarDeclStmt') {
          addVar({
            name: s.init.name,
            type: s.init.type,
            hasInit: Boolean(s.init.init),
            isGlobal: false,
            line: s.init.loc.line,
            scopeFunction,
          });
        }
        visitStmt(s.body, scopeFunction);
      }
    };

    for (const d of ast.decls) {
      if (d.kind === 'VarDeclStmt') {
        addVar({
          name: d.name,
          type: d.type,
          hasInit: Boolean(d.init),
          isGlobal: true,
          line: d.loc.line,
        });
      } else if (d.kind === 'StructDecl') {
        const fields = d.fields.map((f) => ({
          name: f.name,
          type: formatTypeName(f.type),
        }));
        index.structsByName.set(d.name, {
          name: d.name,
          isClass: d.isClass,
          line: d.loc.line,
          fields,
          hasConstructors: d.methods.some((m) => m.isConstructor),
          hasDestructor: d.methods.some((m) => m.isDestructor),
        });
        for (const f of d.fields) {
          const flist = index.fieldsByName.get(f.name) ?? [];
          const { howToSay, mutabilityRule } = buildHowToSay(f.name, f.type, false);
          flist.push({
            structName: d.name,
            isClass: d.isClass,
            fieldName: f.name,
            fieldType: formatTypeName(f.type),
            typeSpec: f.type,
            howToSay,
            mutabilityRule,
            line: f.loc.line,
          });
          index.fieldsByName.set(f.name, flist);
        }
      } else if (d.kind === 'FunctionDecl') {
        const textAddr = formatAddress(0x00401000 + fnIdx * 0x40);
        fnIdx++;
        const params = d.params.map((p) => ({
          name: p.name,
          type: formatTypeName(p.type),
          passingMode: (p.type.isReference
            ? 'reference'
            : p.type.pointerDepth > 0
              ? 'pointer'
              : 'value') as 'value' | 'reference' | 'pointer',
        }));
        const retStr = formatTypeName(d.returnType);
        const summaryLines = summarizeFunctionDecl(d, params, retStr);
        index.funcsByName.set(d.name, {
          name: d.name,
          returnType: retStr,
          params,
          line: d.loc.line,
          textAddress: textAddr,
          description: summaryLines[0],
          summaryLines,
        });
        const maxLine =
          d.body.statements.length > 0
            ? d.body.statements[d.body.statements.length - 1].loc.line + 2
            : d.loc.line + 2;
        index.functionRanges.push({
          name: d.name,
          startLine: d.loc.line,
          endLine: maxLine,
        });

        for (const p of d.params) {
          addVar({
            name: p.name,
            type: p.type,
            hasInit: true,
            isGlobal: false,
            line: p.loc.line,
            scopeFunction: d.name,
          });
        }
        visitStmt(d.body, d.name);
      }
    }
    lastSuccessfulIndex = index;
  } catch {
    // Mid-edit syntax error: keep previously valid declarations + scan current partial lines
    if (lastSuccessfulIndex) {
      for (const [k, v] of lastSuccessfulIndex.varsByName) index.varsByName.set(k, v);
      for (const [k, v] of lastSuccessfulIndex.funcsByName) index.funcsByName.set(k, v);
      for (const [k, v] of lastSuccessfulIndex.structsByName) index.structsByName.set(k, v);
      for (const [k, v] of lastSuccessfulIndex.fieldsByName) index.fieldsByName.set(k, v);
      index.functionRanges = [...lastSuccessfulIndex.functionRanges];
    }
    scanFallbackSymbols(code, index);
  }

  // Also run fallback scanner if parsed cleanly just in case preprocessor macros or header patterns exist
  if (parsedCleanly) {
    scanFallbackSymbols(code, index);
  }

  // Keep memory cache bounded
  if (codeCache.size > 24) {
    const firstKey = codeCache.keys().next().value;
    if (firstKey) codeCache.delete(firstKey);
  }
  codeCache.set(cacheKey, index);
  schedulePersistUserSymbols(index);
  return index;
}

// ============================================================================
// 3. Exact Cursor-Position Token Extractor & Targeted O(1) Lookup
// ============================================================================

function findLiteralAtColumn(
  lineText: string,
  colZero: number
): { kind: 'comment' | 'string' | 'char'; text: string } | null {
  let i = 0;
  while (i < lineText.length) {
    const ch = lineText[i];
    if (ch === '/' && lineText[i + 1] === '/') {
      if (colZero >= i) return { kind: 'comment', text: lineText.slice(i) };
      break;
    }
    if (ch === '/' && lineText[i + 1] === '*') {
      const end = lineText.indexOf('*/', i + 2);
      const stop = end === -1 ? lineText.length : end + 2;
      if (colZero >= i && colZero < stop) return { kind: 'comment', text: lineText.slice(i, stop) };
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i++;
      while (i < lineText.length) {
        if (lineText[i] === '\\') {
          i += 2;
          continue;
        }
        if (lineText[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      if (colZero >= start && colZero < i) {
        return { kind: quote === '"' ? 'string' : 'char', text: lineText.slice(start, i) };
      }
      continue;
    }
    i++;
  }
  return null;
}

function getWordSpanAt(lineText: string, colZero: number): { word: string; start: number; end: number } | null {
  const isWordChar = (c: string) => /[A-Za-z0-9_]/.test(c);
  let idx = colZero;
  if (idx >= lineText.length || !isWordChar(lineText[idx])) {
    if (idx > 0 && isWordChar(lineText[idx - 1])) {
      idx = idx - 1;
    } else {
      return null;
    }
  }
  let start = idx;
  while (start > 0 && isWordChar(lineText[start - 1])) start--;
  let end = idx + 1;
  while (end < lineText.length && isWordChar(lineText[end])) end++;
  return { word: lineText.slice(start, end), start, end };
}

function pickBestDecl(
  candidates: AstDeclMeta[] | undefined,
  line: number,
  index: UserSymbolIndex
): AstDeclMeta | undefined {
  if (!candidates || candidates.length === 0) return undefined;
  const exactLine = candidates.find((c) => c.line === line);
  if (exactLine) return exactLine;
  const enclosingFn = index.functionRanges.find(
    (r) => line >= r.startLine && line <= r.endLine
  )?.name;
  if (enclosingFn) {
    const inScope = candidates.find((c) => c.scopeFunction === enclosingFn && c.line <= line);
    if (inScope) return inScope;
  }
  const prior = [...candidates].filter((c) => c.line <= line).sort((a, b) => b.line - a.line);
  return prior[0] ?? candidates[0];
}

function pickBestLiveBlock(
  ident: string,
  line: number,
  blocks: MemoryBlockData[],
  activeFunction?: string
): MemoryBlockData | undefined {
  return (
    blocks.find((b) => b.name === ident && b.declLine === line) ??
    blocks.find((b) => b.name === ident && activeFunction && b.frameId?.includes(activeFunction)) ??
    blocks.find((b) => b.name === ident)
  );
}

function filterAssemblyForTarget(
  instructions: AssemblyInstruction[],
  targetName: string
): AssemblyInstruction[] {
  return instructions.filter(
    (ins) =>
      ins.targetMemoryIds.includes(targetName) ||
      ins.explanation.toLowerCase().includes(targetName.toLowerCase())
  );
}

export function lookupHoverTokenAtPosition(
  code: string,
  language: LanguageMode,
  line: number,
  column: number,
  activeStep: ExecutionStep | null,
  learningMode: LearningMode,
  lineAssemblyMap: Record<number, AssemblyInstruction[]>
): HoveredTargetInfo | null {
  // O(1) fetch from pre-saved index (already synced while typing)
  const index = syncCodeToHoverDatabase(code, language);
  const lines = code.split('\n');
  const lineText = lines[line - 1] ?? '';
  if (!lineText.trim()) return null;

  const colZero = Math.max(0, Math.min(lineText.length - 1, column - 1));
  const lineInstructions = lineAssemblyMap[line] ?? [];

  // 1. Check comments / string / char literals at cursor position
  const lit = findLiteralAtColumn(lineText, colZero);
  if (lit?.kind === 'comment') {
    return null;
  }
  if (lit?.kind === 'string') {
    const isIncludeHeader = /^\s*#\s*include/.test(lineText);
    if (isIncludeHeader) {
      const headerName = lit.text.slice(1, -1);
      const headerEntry = BUILTIN_SYNTAX_DB.get(headerName);
      if (headerEntry) {
        return { kind: 'syntax', token: headerName, syntaxEntry: headerEntry, instructions: [] };
      }
      return {
        kind: 'syntax',
        token: lit.text,
        syntaxEntry: {
          key: lit.text,
          title: `Local Header ${lit.text}`,
          category: 'Header',
          syntax: `#include ${lit.text}`,
          description: 'Includes a local header file relative to the current source file.',
        },
        instructions: [],
      };
    }
    const rawContent = lit.text.slice(1, -1);
    const byteLen = rawContent.replace(/\\./g, '_').length + 1;
    return {
      kind: 'syntax',
      token: lit.text,
      syntaxEntry: {
        key: lit.text,
        title: `String Literal ${lit.text}`,
        category: 'Literal',
        syntax: `const char str[${byteLen}] = ${lit.text};`,
        description: `Constant character sequence ending with an automatic '\\0' null terminator.`,
        memoryNote: `Occupies ${byteLen} bytes in read-only data (.rodata / .text).`,
      },
      instructions: [],
    };
  }
  if (lit?.kind === 'char') {
    const inner = lit.text.slice(1, -1);
    const charCode =
      inner === '\\0'
        ? 0
        : inner === '\\n'
          ? 10
          : inner === '\\t'
            ? 9
            : inner.length > 0
              ? inner.charCodeAt(inner.length - 1)
              : 0;
    return {
      kind: 'syntax',
      token: lit.text,
      syntaxEntry: {
        key: lit.text,
        title: `Character Literal ${lit.text}`,
        category: 'Literal',
        syntax: `char c = ${lit.text};`,
        description: `Represents ASCII integer value ${charCode} (0x${charCode.toString(16).toUpperCase().padStart(2, '0')}).`,
        memoryNote: 'Stored in 1 byte (8 bits).',
      },
      instructions: [],
    };
  }

  // 2. Check #include <header.h> or #directive
  const trimmed = lineText.trimStart();
  if (trimmed.startsWith('#')) {
    const dirMatch = lineText.match(/#\s*(include|define|ifdef|ifndef|endif|pragma)\b/);
    if (dirMatch) {
      const dirStart = lineText.indexOf('#');
      const dirEnd = dirStart + dirMatch[0].length;
      if (colZero >= dirStart && colZero < dirEnd) {
        const entry = BUILTIN_SYNTAX_DB.get(`#${dirMatch[1]}`);
        if (entry) {
          return { kind: 'syntax', token: `#${dirMatch[1]}`, syntaxEntry: entry, instructions: [] };
        }
      }
    }
    const angleMatch = lineText.match(/<\s*([A-Za-z0-9_./]+)\s*>/);
    if (angleMatch) {
      const start = lineText.indexOf(angleMatch[0]);
      const end = start + angleMatch[0].length;
      if (colZero >= start && colZero < end) {
        const hName = angleMatch[1];
        const entry = BUILTIN_SYNTAX_DB.get(hName) ?? {
          key: hName,
          title: `<${hName}>`,
          category: 'Header' as const,
          syntax: `#include <${hName}>`,
          description: `Standard C/C++ library header included before compilation.`,
        };
        return { kind: 'syntax', token: `<${hName}>`, syntaxEntry: entry, instructions: [] };
      }
    }
  }

  // 3. Check word token directly under cursor
  const span = getWordSpanAt(lineText, colZero);
  if (span) {
    const { word, start, end } = span;

    // 3a. Number literal (integer / hex / float)
    if (/^\d/.test(word) || (start > 0 && /\d/.test(lineText[start - 1]))) {
      const fullNumMatch = lineText.slice(Math.max(0, start - 2), Math.min(lineText.length, end + 6)).match(/(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?[fFlLuU]*)/);
      const numText = fullNumMatch ? fullNumMatch[0] : word;
      const isFloat = numText.includes('.');
      const numVal = numText.startsWith('0x') ? parseInt(numText, 16) : Number(numText.replace(/[fFlLuU]+$/g, ''));
      const validNum = !Number.isNaN(numVal);
      return {
        kind: 'syntax',
        token: numText,
        syntaxEntry: {
          key: numText,
          title: `Numeric Literal: ${numText}`,
          category: 'Literal',
          syntax: isFloat ? `double x = ${numText};` : `int x = ${numText};`,
          description: validNum
            ? isFloat
              ? `Floating-point constant (${numVal}), typed as \`double\` (or \`float\` with \`f\` suffix).`
              : `Integer constant — Decimal: ${numVal} | Hex: 0x${(numVal >>> 0).toString(16).toUpperCase()}`
            : `Numeric constant literal.`,
          memoryNote: isFloat
            ? 'Double literals use 8 bytes (IEEE-754); float literals use 4 bytes.'
            : 'Integer literals default to `int` (4 bytes) unless suffixed.',
        },
        instructions: [],
      };
    }

    // 3b. Qualified C++ symbol (e.g. std::cout, std::cin, std::endl)
    const beforeToken = lineText.slice(0, start);
    const afterToken = lineText.slice(end);
    if (beforeToken.endsWith('std::')) {
      const qEntry = BUILTIN_SYNTAX_DB.get(`std::${word}`);
      if (qEntry) {
        return { kind: 'syntax', token: `std::${word}`, syntaxEntry: qEntry, instructions: [] };
      }
    }
    if (word === 'std' && afterToken.startsWith('::')) {
      const stdEntry = BUILTIN_SYNTAX_DB.get('std');
      if (stdEntry) {
        return { kind: 'syntax', token: 'std', syntaxEntry: stdEntry, instructions: [] };
      }
    }

    // 3c. Member field access after `.` or `->`, OR field declaration line inside struct/class
    const candidateFields = index.fieldsByName.get(word);
    if (candidateFields && candidateFields.length > 0) {
      const declFieldOnLine = candidateFields.find((f) => f.line === line);
      if (/(?:\.|->)\s*$/.test(beforeToken) || declFieldOnLine) {
        return {
          kind: 'field',
          token: word,
          field: declFieldOnLine ?? candidateFields[0],
          instructions: filterAssemblyForTarget(lineInstructions, word),
        };
      }
    }

    // 3d. User-defined variable / parameter / live block (ONLY this exact variable!)
    const blocks = activeStep?.blocks ?? [];
    const astDecl = pickBestDecl(index.varsByName.get(word), line, index);
    const liveBlock = pickBestLiveBlock(word, line, blocks, activeStep?.activeFunction);

    if (astDecl || liveBlock) {
      const singleVar = buildSingleVariableHoverInfo(word, astDecl, liveBlock, blocks, learningMode);
      if (singleVar) {
        return {
          kind: 'variable',
          token: word,
          variable: singleVar,
          instructions: filterAssemblyForTarget(lineInstructions, word),
        };
      }
    }

    // 3e. User-defined function
    const userFn = index.funcsByName.get(word);
    if (userFn) {
      return {
        kind: 'function',
        token: word,
        fn: userFn,
        instructions:
          userFn.line === line || lineText.includes(`${word}(`) ? lineInstructions : [],
      };
    }

    // 3f. User-defined struct / class
    const userStruct = index.structsByName.get(word);
    if (userStruct) {
      return {
        kind: 'struct',
        token: word,
        structInfo: userStruct,
        instructions: [],
      };
    }

    // 3g. User-defined #define macro
    const userMacro = index.macrosByName.get(word);
    if (userMacro) {
      return {
        kind: 'macro',
        token: word,
        macro: userMacro,
        instructions: [],
      };
    }

    // 3h. Built-in C/C++ keyword, type, modifier, stdlib function, stream, or constant
    const builtin = BUILTIN_SYNTAX_DB.get(word);
    if (builtin) {
      const isStmtKeyword = ['if', 'else', 'for', 'while', 'do', 'return', 'new', 'delete'].includes(
        word
      );
      return {
        kind: 'syntax',
        token: word,
        syntaxEntry: builtin,
        instructions: isStmtKeyword ? lineInstructions : [],
      };
    }

    // Unknown identifier (e.g. external library symbol or undeclared identifier)
    return {
      kind: 'syntax',
      token: word,
      syntaxEntry: {
        key: word,
        title: word,
        category: 'Keyword',
        syntax: word,
        description:
          'Identifier not declared yet in the current scope (could be a typo, standard library symbol, or external identifier).',
      },
      instructions: [],
    };
  }

  // 4. Check operator or punctuation directly at cursor position
  const twoCharAt = lineText.slice(colZero, colZero + 2);
  const twoCharBefore = colZero > 0 ? lineText.slice(colZero - 1, colZero + 1) : '';
  const twoCharOp = BUILTIN_SYNTAX_DB.has(twoCharAt)
    ? twoCharAt
    : BUILTIN_SYNTAX_DB.has(twoCharBefore)
      ? twoCharBefore
      : null;

  if (twoCharOp) {
    const entry = BUILTIN_SYNTAX_DB.get(twoCharOp)!;
    const isExecOp = ['+=', '-=', '*=', '/=', '%=', '++', '--', '==', '!=', '<=', '>=', '<<'].includes(
      twoCharOp
    );
    return {
      kind: 'syntax',
      token: twoCharOp,
      syntaxEntry: entry,
      instructions: isExecOp ? lineInstructions : [],
    };
  }

  const oneChar = lineText[colZero];
  if (oneChar && BUILTIN_SYNTAX_DB.has(oneChar)) {
    const entry = BUILTIN_SYNTAX_DB.get(oneChar)!;
    const isExecOp = ['=', '+', '-', '*', '/', '%', ';'].includes(oneChar);
    return {
      kind: 'syntax',
      token: oneChar,
      syntaxEntry: entry,
      instructions: isExecOp ? lineInstructions : [],
    };
  }

  // 5. Fallback: hovering whitespace on an executable line with assembly instructions
  if (lineInstructions.length > 0) {
    return {
      kind: 'line-assembly',
      token: `Line ${line}`,
      instructions: lineInstructions,
    };
  }

  return null;
}
