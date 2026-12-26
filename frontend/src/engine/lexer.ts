export type TokenType =
  | 'KEYWORD'
  | 'IDENT'
  | 'NUMBER'
  | 'FLOAT'
  | 'CHAR'
  | 'STRING'
  | 'OPERATOR'
  | 'PUNCT'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  line: number;
  column: number;
  raw?: string;
}

export class LexerError extends Error {
  line: number;
  column: number;
  constructor(message: string, line: number, column: number) {
    super(message);
    this.name = 'LexerError';
    this.line = line;
    this.column = column;
  }
}

const KEYWORDS = new Set([
  'int',
  'char',
  'float',
  'double',
  'bool',
  'short',
  'long',
  'unsigned',
  'signed',
  'void',
  'const',
  'static',
  'auto',
  'extern',
  'register',
  'struct',
  'class',
  'public',
  'private',
  'protected',
  'if',
  'else',
  'while',
  'do',
  'for',
  'return',
  'break',
  'continue',
  'sizeof',
  'new',
  'delete',
  'nullptr',
  'NULL',
  'true',
  'false',
  'using',
  'namespace',
  'typedef',
]);

const MULTI_OPS = [
  '<<=',
  '>>=',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '->',
  '<<',
  '>>',
  '::',
];

const SINGLE_OPS = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '=',
  '<',
  '>',
  '!',
  '&',
  '|',
  '^',
  '~',
  '.',
  '?',
  ':',
]);

const PUNCTS = new Set(['(', ')', '{', '}', '[', ']', ';', ',']);

export interface LexResult {
  tokens: Token[];
  includes: string[];
  defines: Record<string, string>;
}

function unescapeChar(ch: string): string {
  switch (ch) {
    case 'n':
      return '\n';
    case 't':
      return '\t';
    case 'r':
      return '\r';
    case '0':
      return '\0';
    case '\\':
      return '\\';
    case "'":
      return "'";
    case '"':
      return '"';
    default:
      return ch;
  }
}

export function tokenize(source: string): LexResult {
  const tokens: Token[] = [];
  const includes: string[] = [];
  const defines: Record<string, string> = {};

  let i = 0;
  let line = 1;
  let col = 1;

  const peek = (offset = 0) => source[i + offset] ?? '';
  const advance = () => {
    const ch = source[i++] ?? '';
    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };

  while (i < source.length) {
    const ch = peek();

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance();
      continue;
    }

    // Line comment
    if (ch === '/' && peek(1) === '/') {
      while (i < source.length && peek() !== '\n') {
        advance();
      }
      continue;
    }

    // Block comment
    if (ch === '/' && peek(1) === '*') {
      const startLine = line;
      const startCol = col;
      advance();
      advance();
      while (i < source.length && !(peek() === '*' && peek(1) === '/')) {
        advance();
      }
      if (i >= source.length) {
        throw new LexerError('Unterminated block comment /* ... */', startLine, startCol);
      }
      advance();
      advance();
      continue;
    }

    // Preprocessor directive (#include, #define, etc.)
    if (ch === '#') {
      const startLine = line;
      let directive = '';
      while (i < source.length && peek() !== '\n') {
        directive += advance();
      }
      const trimmed = directive.trim();
      const incMatch = /^#\s*include\s+[<"]([^>"]+)[>"]/.exec(trimmed);
      if (incMatch) {
        includes.push(incMatch[1]);
      } else {
        const defMatch = /^#\s*define\s+([A-Za-z_]\w*)\s+(.+)$/.exec(trimmed);
        if (defMatch) {
          defines[defMatch[1]] = defMatch[2].trim();
        } else if (!/^#\s*(pragma|ifndef|ifdef|endif|define)/.test(trimmed)) {
          throw new LexerError(`Unsupported preprocessor directive: ${trimmed}`, startLine, 1);
        }
      }
      continue;
    }

    // String literal
    if (ch === '"') {
      const startLine = line;
      const startCol = col;
      advance();
      let str = '';
      while (i < source.length && peek() !== '"') {
        if (peek() === '\n') {
          throw new LexerError('Unterminated string literal', startLine, startCol);
        }
        if (peek() === '\\') {
          advance();
          if (i >= source.length) {
            throw new LexerError('Unterminated escape sequence in string', startLine, startCol);
          }
          str += unescapeChar(advance());
        } else {
          str += advance();
        }
      }
      if (i >= source.length) {
        throw new LexerError('Unterminated string literal', startLine, startCol);
      }
      advance();
      tokens.push({ type: 'STRING', value: str, line: startLine, column: startCol });
      continue;
    }

    // Char literal
    if (ch === "'") {
      const startLine = line;
      const startCol = col;
      advance();
      let val = '';
      if (peek() === '\\') {
        advance();
        val = unescapeChar(advance());
      } else if (i < source.length && peek() !== "'") {
        val = advance();
      } else {
        throw new LexerError('Empty character literal', startLine, startCol);
      }
      if (peek() !== "'") {
        throw new LexerError('Character literal must be a single character', startLine, startCol);
      }
      advance();
      tokens.push({ type: 'CHAR', value: val, line: startLine, column: startCol });
      continue;
    }

    // Numbers (int, hex, float)
    if (/[0-9]/.test(ch)) {
      const startLine = line;
      const startCol = col;
      let numStr = '';
      let isFloat = false;
      if (ch === '0' && (peek(1) === 'x' || peek(1) === 'X')) {
        numStr += advance() + advance();
        while (/[0-9a-fA-F]/.test(peek())) {
          numStr += advance();
        }
      } else {
        while (/[0-9]/.test(peek())) {
          numStr += advance();
        }
        if (peek() === '.' && /[0-9]/.test(peek(1))) {
          isFloat = true;
          numStr += advance();
          while (/[0-9]/.test(peek())) {
            numStr += advance();
          }
        }
        if (peek() === 'f' || peek() === 'F') {
          isFloat = true;
          advance();
        } else if (peek() === 'l' || peek() === 'L' || peek() === 'u' || peek() === 'U') {
          advance();
          if (peek() === 'l' || peek() === 'L') advance();
        }
      }
      tokens.push({
        type: isFloat ? 'FLOAT' : 'NUMBER',
        value: numStr,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Identifiers & keywords
    if (/[A-Za-z_]/.test(ch)) {
      const startLine = line;
      const startCol = col;
      let ident = '';
      while (/[A-Za-z0-9_]/.test(peek())) {
        ident += advance();
      }
      // Simple #define numeric/string macro substitution
      if (defines[ident] !== undefined && /^[0-9]+(\.[0-9]+)?$/.test(defines[ident])) {
        const isF = defines[ident].includes('.');
        tokens.push({
          type: isF ? 'FLOAT' : 'NUMBER',
          value: defines[ident],
          line: startLine,
          column: startCol,
        });
        continue;
      }
      tokens.push({
        type: KEYWORDS.has(ident) ? 'KEYWORD' : 'IDENT',
        value: ident,
        line: startLine,
        column: startCol,
      });
      continue;
    }

    // Multi-char operators
    const two = ch + peek(1);
    const three = two + peek(2);
    if (MULTI_OPS.includes(three)) {
      const startLine = line;
      const startCol = col;
      advance();
      advance();
      advance();
      tokens.push({ type: 'OPERATOR', value: three, line: startLine, column: startCol });
      continue;
    }
    if (MULTI_OPS.includes(two)) {
      const startLine = line;
      const startCol = col;
      advance();
      advance();
      tokens.push({ type: 'OPERATOR', value: two, line: startLine, column: startCol });
      continue;
    }

    // Punctuation
    if (PUNCTS.has(ch)) {
      const startLine = line;
      const startCol = col;
      advance();
      tokens.push({ type: 'PUNCT', value: ch, line: startLine, column: startCol });
      continue;
    }

    // Single-char operators
    if (SINGLE_OPS.has(ch)) {
      const startLine = line;
      const startCol = col;
      advance();
      tokens.push({ type: 'OPERATOR', value: ch, line: startLine, column: startCol });
      continue;
    }

    throw new LexerError(`Unexpected character '${ch}'`, line, col);
  }

  tokens.push({ type: 'EOF', value: '', line, column: col });
  return { tokens, includes, defines };
}
