import type * as Monaco from 'monaco-editor';
import { TypeSpec } from '../engine/ast';
import { formatTypeName } from '../engine/memoryModel';
import { parseProgram } from '../engine/parser';

interface CatalogTemplate {
  label: string;
  kind: 'Keyword' | 'Function' | 'Constant' | 'Variable' | 'Struct';
  syntax: string;
  description: string;
}

const PREDEFINED_CATALOG: CatalogTemplate[] = [
  // Predefined constants & streams
  {
    label: 'NULL',
    kind: 'Constant',
    syntax: 'int *p = NULL;',
    description: 'Predefined null pointer constant (address 0x0). Indicates a pointer safely points nowhere.',
  },
  {
    label: 'nullptr',
    kind: 'Constant',
    syntax: 'int *p = nullptr;',
    description: 'C++11 type-safe null pointer literal. Preferred over NULL in modern C++.',
  },
  {
    label: 'true',
    kind: 'Constant',
    syntax: 'bool flag = true;',
    description: 'Predefined boolean truth constant (value 1).',
  },
  {
    label: 'false',
    kind: 'Constant',
    syntax: 'bool flag = false;',
    description: 'Predefined boolean false constant (value 0).',
  },
  {
    label: 'EOF',
    kind: 'Constant',
    syntax: 'while (ch != EOF)',
    description: 'Predefined End-Of-File integer constant from <stdio.h> (typically -1).',
  },
  {
    label: 'INT_MAX',
    kind: 'Constant',
    syntax: 'int maxVal = INT_MAX;',
    description: 'Maximum value of a signed 32-bit int (2,147,483,647) from <limits.h>.',
  },
  {
    label: 'INT_MIN',
    kind: 'Constant',
    syntax: 'int minVal = INT_MIN;',
    description: 'Minimum value of a signed 32-bit int (-2,147,483,648) from <limits.h>.',
  },
  {
    label: 'stdout',
    kind: 'Variable',
    syntax: 'fprintf(stdout, "Hello\\n");',
    description: 'Predefined standard output stream (FILE *) connected to the console.',
  },
  {
    label: 'stdin',
    kind: 'Variable',
    syntax: 'fgets(buf, sizeof(buf), stdin);',
    description: 'Predefined standard input stream (FILE *) connected to keyboard input.',
  },
  {
    label: 'stderr',
    kind: 'Variable',
    syntax: 'fprintf(stderr, "Error!\\n");',
    description: 'Predefined unbuffered standard error output stream (FILE *).',
  },
  {
    label: 'std::cout',
    kind: 'Variable',
    syntax: 'std::cout << value << std::endl;',
    description: 'Predefined C++ standard output stream object from <iostream>.',
  },
  {
    label: 'std::cin',
    kind: 'Variable',
    syntax: 'std::cin >> value;',
    description: 'Predefined C++ standard input stream object from <iostream>.',
  },
  {
    label: 'std::endl',
    kind: 'Constant',
    syntax: 'std::cout << x << std::endl;',
    description: 'Inserts a newline character and flushes the std::cout output buffer.',
  },

  // Storage classes & qualifiers
  {
    label: 'const',
    kind: 'Keyword',
    syntax: 'const type name = value;',
    description: 'Marks a variable or pointer target as read-only after initialization.',
  },
  {
    label: 'static',
    kind: 'Keyword',
    syntax: 'static type name = value;',
    description: 'Static storage class: persists in .data/.bss for the whole program and keeps its value across calls.',
  },
  {
    label: 'auto',
    kind: 'Keyword',
    syntax: 'auto type name;',
    description: 'Automatic storage class (default for local Stack variables; removed when function returns).',
  },
  {
    label: 'register',
    kind: 'Keyword',
    syntax: 'register int i;',
    description: 'Hints the compiler to keep a local variable in a fast CPU register (cannot take & address in C).',
  },
  {
    label: 'extern',
    kind: 'Keyword',
    syntax: 'extern type name;',
    description: 'Declares a global variable defined elsewhere without allocating new storage.',
  },

  // Data types
  {
    label: 'int',
    kind: 'Keyword',
    syntax: 'int name = 10;',
    description: 'Signed integer type (typically 4 bytes on x86-64).',
  },
  {
    label: 'char',
    kind: 'Keyword',
    syntax: "char name = 'A';",
    description: '1-byte character / small integer type storing ASCII codes.',
  },
  {
    label: 'float',
    kind: 'Keyword',
    syntax: 'float name = 5.5;',
    description: '32-bit (4-byte) IEEE-754 single-precision floating-point number.',
  },
  {
    label: 'double',
    kind: 'Keyword',
    syntax: 'double name = 3.14;',
    description: '64-bit (8-byte) IEEE-754 double-precision floating-point number.',
  },
  {
    label: 'bool',
    kind: 'Keyword',
    syntax: 'bool name = true;',
    description: '1-byte boolean type holding true (1) or false (0).',
  },
  {
    label: 'short',
    kind: 'Keyword',
    syntax: 'short name = 10;',
    description: '16-bit (2-byte) signed integer type.',
  },
  {
    label: 'long',
    kind: 'Keyword',
    syntax: 'long name = 100;',
    description: 'Long integer type (4 bytes on Win64 LLP64, 8 bytes on Linux LP64).',
  },
  {
    label: 'unsigned',
    kind: 'Keyword',
    syntax: 'unsigned int count = 0;',
    description: 'Type modifier for non-negative integers only.',
  },
  {
    label: 'void',
    kind: 'Keyword',
    syntax: 'void fn()  |  void *ptr;',
    description: 'Represents no return value for functions, or an untyped generic pointer (void *).',
  },
  {
    label: 'size_t',
    kind: 'Keyword',
    syntax: 'size_t bytes = sizeof(int);',
    description: 'Predefined unsigned integer type returned by sizeof() and passed to malloc().',
  },
  {
    label: 'struct',
    kind: 'Struct',
    syntax: 'struct Name { type field; };',
    description: 'Groups multiple fields into one contiguous user-defined structure.',
  },
  {
    label: 'class',
    kind: 'Struct',
    syntax: 'class Name { public: ... };',
    description: 'Defines a C++ class bundling data fields with constructors, destructors, and methods.',
  },
  {
    label: 'typedef',
    kind: 'Keyword',
    syntax: 'typedef existing_type alias;',
    description: 'Creates a type alias for an existing type.',
  },
  {
    label: 'public',
    kind: 'Keyword',
    syntax: 'public:',
    description: 'C++ access specifier making class members accessible from outside the class.',
  },
  {
    label: 'private',
    kind: 'Keyword',
    syntax: 'private:',
    description: 'C++ access specifier restricting class members to class methods.',
  },

  // Control flow keywords
  {
    label: 'if',
    kind: 'Keyword',
    syntax: 'if (condition) { ... }',
    description: 'Executes the block when condition evaluates to non-zero (true).',
  },
  {
    label: 'else',
    kind: 'Keyword',
    syntax: 'else { ... }',
    description: 'Alternative branch when the preceding if condition is false.',
  },
  {
    label: 'for',
    kind: 'Keyword',
    syntax: 'for (init; condition; update) { ... }',
    description: 'Counter-controlled loop keyword.',
  },
  {
    label: 'while',
    kind: 'Keyword',
    syntax: 'while (condition) { ... }',
    description: 'Condition-controlled loop keyword.',
  },
  {
    label: 'do',
    kind: 'Keyword',
    syntax: 'do { ... } while (condition);',
    description: 'Post-tested loop that executes its body at least once.',
  },
  {
    label: 'break',
    kind: 'Keyword',
    syntax: 'break;',
    description: 'Exits the innermost enclosing loop immediately.',
  },
  {
    label: 'continue',
    kind: 'Keyword',
    syntax: 'continue;',
    description: 'Skips the remainder of the current loop iteration.',
  },
  {
    label: 'return',
    kind: 'Keyword',
    syntax: 'return value;',
    description: 'Returns control (and optionally a value) from the current function to its caller.',
  },
  {
    label: 'using',
    kind: 'Keyword',
    syntax: 'using namespace std;',
    description: 'Brings identifiers from a C++ namespace into the current scope.',
  },
  {
    label: 'namespace',
    kind: 'Keyword',
    syntax: 'using namespace std;',
    description: 'C++ keyword for declaring or importing a named scope.',
  },

  // Standard library functions & operators
  {
    label: 'printf',
    kind: 'Function',
    syntax: 'int printf(const char *format, ...);',
    description: 'Prints formatted text to stdout (%d int, %c char, %f float, %s string, %p pointer).',
  },
  {
    label: 'scanf',
    kind: 'Function',
    syntax: 'int scanf(const char *format, ...);',
    description: 'Reads formatted input from stdin into variable addresses.',
  },
  {
    label: 'puts',
    kind: 'Function',
    syntax: 'int puts(const char *str);',
    description: 'Writes a string followed by a newline to stdout.',
  },
  {
    label: 'malloc',
    kind: 'Function',
    syntax: 'void *malloc(size_t bytes);',
    description: 'Allocates uninitialized memory on the Heap and returns its starting address (or NULL).',
  },
  {
    label: 'calloc',
    kind: 'Function',
    syntax: 'void *calloc(size_t count, size_t elem_size);',
    description: 'Allocates zero-initialized array memory on the Heap.',
  },
  {
    label: 'realloc',
    kind: 'Function',
    syntax: 'void *realloc(void *ptr, size_t new_bytes);',
    description: 'Resizes a previously allocated Heap block and preserves existing contents.',
  },
  {
    label: 'free',
    kind: 'Function',
    syntax: 'void free(void *ptr);',
    description: 'Releases Heap memory back to the allocator.',
  },
  {
    label: 'sizeof',
    kind: 'Keyword',
    syntax: 'sizeof(type)  |  sizeof(expression)',
    description: 'Returns the memory size in bytes on the target architecture.',
  },
  {
    label: 'new',
    kind: 'Keyword',
    syntax: 'T *p = new T;  |  T *arr = new T[n];',
    description: 'C++ operator that allocates Heap memory and runs the constructor.',
  },
  {
    label: 'delete',
    kind: 'Keyword',
    syntax: 'delete ptr;  |  delete[] arr;',
    description: 'C++ operator that runs the destructor and frees Heap memory.',
  },
];

function mapKind(
  monaco: typeof Monaco,
  kind: CatalogTemplate['kind']
): Monaco.languages.CompletionItemKind {
  switch (kind) {
    case 'Function':
      return monaco.languages.CompletionItemKind.Function;
    case 'Constant':
      return monaco.languages.CompletionItemKind.Constant;
    case 'Variable':
      return monaco.languages.CompletionItemKind.Variable;
    case 'Struct':
      return monaco.languages.CompletionItemKind.Struct;
    default:
      return monaco.languages.CompletionItemKind.Keyword;
  }
}

export function buildCompletionItems(
  monaco: typeof Monaco,
  code: string,
  linePrefix: string,
  range: Monaco.IRange
): Monaco.languages.CompletionItem[] {
  const suggestions: Monaco.languages.CompletionItem[] = [];

  // 1. Header suggestions after #include
  if (/#\s*include\s*<?[A-Za-z0-9_.]*$/.test(linePrefix)) {
    const headers: [string, string][] = [
      ['stdio.h', 'Standard C input/output (printf, puts, scanf, FILE, NULL)'],
      ['stdlib.h', 'Dynamic memory & utilities (malloc, calloc, realloc, free, NULL)'],
      ['string.h', 'C string utilities (strlen, strcpy, strcmp)'],
      ['stdbool.h', 'Boolean type (bool, true, false) in C'],
      ['limits.h', 'Integer limits (INT_MAX, INT_MIN)'],
      ['iostream', 'C++ I/O streams (std::cout, std::cin, std::endl)'],
      ['cstdlib', 'C++ wrapper for malloc, calloc, realloc, free'],
    ];
    for (const [h, desc] of headers) {
      suggestions.push({
        label: `<${h}>`,
        kind: monaco.languages.CompletionItemKind.File,
        insertText: linePrefix.includes('<') ? `${h}>` : `<${h}>`,
        detail: `#include <${h}>`,
        documentation: { value: `**Header:** \`#include <${h}>\`\n\n${desc}` },
        range,
      });
    }
    return suggestions;
  }

  // 2. User-defined variables, functions, structs & fields from current document (identifier only, no made-up statements)
  try {
    const ast = parseProgram(code);
    const seenNames = new Set<string>();
    const structMap = new Map<string, { name: string; type: TypeSpec }[]>();

    const pushUserVar = (name: string, type: TypeSpec, role: string, line: number) => {
      if (seenNames.has(name)) return;
      seenNames.add(name);
      const tStr = formatTypeName(type);
      suggestions.push({
        label: name,
        kind: monaco.languages.CompletionItemKind.Variable,
        insertText: name,
        detail: `${tStr} (${role})`,
        documentation: {
          value: `**User-defined ${role}** (line ${line})\n\n**Declared as:** \`${tStr} ${name}\``,
        },
        range,
      });
    };

    for (const decl of ast.decls) {
      if (decl.kind === 'StructDecl') {
        structMap.set(
          decl.name,
          decl.fields.map((f) => ({ name: f.name, type: f.type }))
        );
        suggestions.push({
          label: decl.name,
          kind: monaco.languages.CompletionItemKind.Struct,
          insertText: decl.name,
          detail: `${decl.isClass ? 'class' : 'struct'} ${decl.name}`,
          documentation: {
            value: `**User-defined ${decl.isClass ? 'class' : 'struct'}** (line ${decl.loc.line})\n\n**Syntax:** \`${decl.isClass ? '' : 'struct '}${decl.name} var;\``,
          },
          range,
        });
      } else if (decl.kind === 'FunctionDecl') {
        if (!seenNames.has(decl.name)) {
          seenNames.add(decl.name);
          const sigParams = decl.params
            .map((p) => `${formatTypeName(p.type)} ${p.name}`)
            .join(', ');
          const retStr = formatTypeName(decl.returnType);
          suggestions.push({
            label: decl.name,
            kind: monaco.languages.CompletionItemKind.Function,
            insertText: decl.name,
            detail: `${retStr} ${decl.name}(${sigParams})`,
            documentation: {
              value: `**User-defined function** (line ${decl.loc.line})\n\n**Signature:** \`${retStr} ${decl.name}(${sigParams})\``,
            },
            range,
          });
        }

        for (const p of decl.params) {
          pushUserVar(
            p.name,
            p.type,
            p.type.isReference ? 'reference parameter' : p.type.pointerDepth > 0 ? 'pointer parameter' : 'parameter',
            p.loc.line
          );
        }

        const walk = (stmts: unknown[]) => {
          for (const st of stmts as {
            kind: string;
            name?: string;
            type?: TypeSpec;
            loc?: { line: number };
            statements?: unknown[];
            thenBranch?: unknown;
            elseBranch?: unknown;
            body?: unknown;
            init?: unknown;
          }[]) {
            if (!st) continue;
            if (st.kind === 'VarDeclStmt' && st.name && st.type) {
              pushUserVar(st.name, st.type, 'local variable', st.loc?.line ?? 1);
            } else if (st.kind === 'BlockStmt' && st.statements) {
              walk(st.statements);
            } else if (st.kind === 'IfStmt') {
              walk([st.thenBranch, st.elseBranch]);
            } else if (
              (st.kind === 'WhileStmt' || st.kind === 'DoWhileStmt' || st.kind === 'ForStmt') &&
              st.body
            ) {
              if (st.init) walk([st.init]);
              walk([st.body]);
            }
          }
        };
        walk(decl.body.statements);
      } else if (decl.kind === 'VarDeclStmt') {
        pushUserVar(decl.name, decl.type, 'global variable', decl.loc.line);
      }
    }

    if (/(?:\.|->)\w*$/.test(linePrefix)) {
      for (const [sName, fields] of structMap.entries()) {
        for (const f of fields) {
          const fTypeStr = formatTypeName(f.type);
          suggestions.push({
            label: f.name,
            kind: monaco.languages.CompletionItemKind.Field,
            insertText: f.name,
            detail: `${fTypeStr} (${sName}.${f.name})`,
            documentation: {
              value: `**Member of ${sName}**\n\n**Type:** \`${fTypeStr}\``,
            },
            range,
          });
        }
      }
      return suggestions;
    }
  } catch {
    // Fall back cleanly to predefined catalog while mid-edit
  }

  // 3. Predefined keywords, constants & functions (inserts ONLY the exact identifier, never a full statement)
  for (const item of PREDEFINED_CATALOG) {
    suggestions.push({
      label: item.label,
      kind: mapKind(monaco, item.kind),
      insertText: item.label,
      detail: item.syntax,
      documentation: {
        value: `${item.description}\n\n**Syntax:**\n\`\`\`c\n${item.syntax}\n\`\`\``,
      },
      range,
    });
  }

  return suggestions;
}
