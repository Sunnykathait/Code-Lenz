import {
  BlockStmt,
  Expr,
  ExprStmt,
  FunctionDecl,
  MethodDecl,
  ParamDecl,
  ProgramAST,
  SourceLoc,
  Stmt,
  StructDecl,
  StructFieldDecl,
  TopLevelDecl,
  TypeSpec,
  VarDeclStmt,
} from './ast';
import { LexerError, Token, tokenize } from './lexer';

export class ParseError extends Error {
  line: number;
  column: number;
  constructor(message: string, line: number, column: number) {
    super(message);
    this.name = 'ParseError';
    this.line = line;
    this.column = column;
  }
}

const BASE_TYPE_KEYWORDS = new Set([
  'int',
  'char',
  'float',
  'double',
  'bool',
  'short',
  'long',
  'void',
  'unsigned',
  'signed',
]);

export function parseProgram(source: string): ProgramAST {
  let lexResult;
  try {
    lexResult = tokenize(source);
  } catch (e) {
    if (e instanceof LexerError) {
      throw new ParseError(e.message, e.line, e.column);
    }
    throw e;
  }

  const tokens = lexResult.tokens;
  let pos = 0;
  const knownTypes = new Set<string>(['size_t']);

  const peek = (offset = 0): Token => tokens[pos + offset] ?? tokens[tokens.length - 1];
  const advance = (): Token => tokens[pos++] ?? tokens[tokens.length - 1];
  const check = (type: Token['type'], value?: string): boolean => {
    const t = peek();
    if (t.type !== type) return false;
    if (value !== undefined && t.value !== value) return false;
    return true;
  };
  const match = (type: Token['type'], value?: string): boolean => {
    if (check(type, value)) {
      advance();
      return true;
    }
    return false;
  };
  const expect = (type: Token['type'], value?: string, msg?: string): Token => {
    const t = peek();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      throw new ParseError(
        msg ?? `Expected '${value ?? type}', got '${t.value || 'end of file'}'`,
        t.line,
        t.column
      );
    }
    return advance();
  };

  const locOf = (t: Token): SourceLoc => ({ line: t.line, column: t.column });

  const isTypeStart = (offset = 0): boolean => {
    const t = peek(offset);
    if (t.type === 'KEYWORD') {
      return (
        BASE_TYPE_KEYWORDS.has(t.value) ||
        t.value === 'const' ||
        t.value === 'static' ||
        t.value === 'auto' ||
        t.value === 'extern' ||
        t.value === 'register' ||
        t.value === 'struct' ||
        t.value === 'class'
      );
    }
    if (t.type === 'IDENT' && knownTypes.has(t.value)) {
      return true;
    }
    return false;
  };

  const parseTypeBase = (): TypeSpec => {
    let isConst = false;
    let storageClass: TypeSpec['storageClass'];
    while (
      check('KEYWORD', 'const') ||
      check('KEYWORD', 'static') ||
      check('KEYWORD', 'auto') ||
      check('KEYWORD', 'extern') ||
      check('KEYWORD', 'register')
    ) {
      const kw = advance().value;
      if (kw === 'const') isConst = true;
      else storageClass = kw as TypeSpec['storageClass'];
    }
    let isStruct = false;
    let isClass = false;
    let isUnsigned = false;

    const parsePointers = () => {
      const pointerLevels: { isConst: boolean }[] = [];
      while (match('OPERATOR', '*')) {
        let ptrConst = false;
        while (match('KEYWORD', 'const')) {
          ptrConst = true;
        }
        pointerLevels.push({ isConst: ptrConst });
      }
      return pointerLevels;
    };

    if (match('KEYWORD', 'struct')) {
      isStruct = true;
      const nameTok = expect('IDENT', undefined, 'Expected struct name');
      knownTypes.add(nameTok.value);
      const pointerLevels = parsePointers();
      return {
        base: nameTok.value,
        pointerDepth: pointerLevels.length,
        pointerLevels,
        arrayDims: [],
        isConst,
        storageClass,
        isStruct: true,
      };
    }

    if (match('KEYWORD', 'class')) {
      isClass = true;
      const nameTok = expect('IDENT', undefined, 'Expected class name');
      knownTypes.add(nameTok.value);
      const pointerLevels = parsePointers();
      return {
        base: nameTok.value,
        pointerDepth: pointerLevels.length,
        pointerLevels,
        arrayDims: [],
        isConst,
        storageClass,
        isClass: true,
      };
    }

    if (match('KEYWORD', 'unsigned')) isUnsigned = true;
    else if (match('KEYWORD', 'signed')) isUnsigned = false;

    const t = peek();
    let base = '';
    if (t.type === 'KEYWORD' && BASE_TYPE_KEYWORDS.has(t.value)) {
      advance();
      base = t.value;
      // handle "long int", "long long", "short int", etc.
      if (base === 'long' && check('KEYWORD', 'long')) {
        advance();
        base = 'long long';
      } else if ((base === 'long' || base === 'short') && check('KEYWORD', 'int')) {
        advance();
      }
    } else if (t.type === 'IDENT' && knownTypes.has(t.value)) {
      advance();
      base = t.value === 'size_t' ? 'long' : t.value;
    } else if (isUnsigned) {
      base = 'int';
    } else {
      throw new ParseError(`Expected type name, found '${t.value}'`, t.line, t.column);
    }

    while (match('KEYWORD', 'const')) {
      isConst = true;
    }

    const pointerLevels = parsePointers();
    const isReference = match('OPERATOR', '&');

    return {
      base,
      pointerDepth: pointerLevels.length,
      pointerLevels,
      arrayDims: [],
      isConst,
      isReference,
      storageClass,
      isUnsigned,
      isStruct,
      isClass,
    };
  };

  const parseArrayDims = (): number[] => {
    const dims: number[] = [];
    while (match('PUNCT', '[')) {
      if (check('PUNCT', ']')) {
        advance();
        dims.push(-1);
      } else {
        const num = expect('NUMBER', undefined, 'Array size must be an integer constant');
        dims.push(parseInt(num.value, 10));
        expect('PUNCT', ']');
      }
    }
    return dims;
  };

  const parseStructOrClass = (): StructDecl => {
    const startTok = advance(); // 'struct' or 'class'
    const isClass = startTok.value === 'class';
    const nameTok = expect('IDENT', undefined, `Expected ${startTok.value} name`);
    knownTypes.add(nameTok.value);
    expect('PUNCT', '{');

    const fields: StructFieldDecl[] = [];
    const methods: MethodDecl[] = [];

    while (!check('PUNCT', '}') && !check('EOF')) {
      if (
        check('KEYWORD', 'public') ||
        check('KEYWORD', 'private') ||
        check('KEYWORD', 'protected')
      ) {
        advance();
        expect('OPERATOR', ':');
        continue;
      }

      // Constructor: ClassName(...)
      if (check('IDENT', nameTok.value) && peek(1).value === '(') {
        const mTok = advance();
        expect('PUNCT', '(');
        const params = parseParamList();
        expect('PUNCT', ')');
        const body = parseBlock();
        methods.push({
          name: mTok.value,
          isConstructor: true,
          isDestructor: false,
          returnType: { base: 'void', pointerDepth: 0, arrayDims: [] },
          params,
          body,
          loc: locOf(mTok),
        });
        continue;
      }

      // Destructor: ~ClassName()
      if (check('OPERATOR', '~') && peek(1).value === nameTok.value) {
        const dTok = advance();
        advance();
        expect('PUNCT', '(');
        expect('PUNCT', ')');
        const body = parseBlock();
        methods.push({
          name: `~${nameTok.value}`,
          isConstructor: false,
          isDestructor: true,
          returnType: { base: 'void', pointerDepth: 0, arrayDims: [] },
          params: [],
          body,
          loc: locOf(dTok),
        });
        continue;
      }

      // Member field or method
      const memberType = parseTypeBase();
      const memberTok = expect('IDENT', undefined, 'Expected member name');
      if (check('PUNCT', '(')) {
        advance();
        const params = parseParamList();
        expect('PUNCT', ')');
        const body = parseBlock();
        methods.push({
          name: memberTok.value,
          isConstructor: false,
          isDestructor: false,
          returnType: memberType,
          params,
          body,
          loc: locOf(memberTok),
        });
      } else {
        const dims = parseArrayDims();
        fields.push({
          name: memberTok.value,
          type: { ...memberType, arrayDims: dims },
          loc: locOf(memberTok),
        });
        while (match('PUNCT', ',')) {
          const extraLevels: { isConst: boolean }[] = [];
          while (match('OPERATOR', '*')) {
            let ptrC = false;
            while (match('KEYWORD', 'const')) ptrC = true;
            extraLevels.push({ isConst: ptrC });
          }
          const extraTok = expect('IDENT');
          const extraDims = parseArrayDims();
          const combinedLevels = [...(memberType.pointerLevels ?? []), ...extraLevels];
          fields.push({
            name: extraTok.value,
            type: {
              ...memberType,
              pointerDepth: memberType.pointerDepth + extraLevels.length,
              pointerLevels: combinedLevels,
              arrayDims: extraDims,
            },
            loc: locOf(extraTok),
          });
        }
        expect('PUNCT', ';');
      }
    }

    expect('PUNCT', '}');
    expect('PUNCT', ';');
    return {
      kind: 'StructDecl',
      name: nameTok.value,
      isClass,
      fields,
      methods,
      loc: locOf(startTok),
    };
  };

  const parseParamList = (): ParamDecl[] => {
    const params: ParamDecl[] = [];
    if (check('PUNCT', ')')) return params;
    if (check('KEYWORD', 'void') && peek(1).value === ')') {
      advance();
      return params;
    }
    do {
      const pType = parseTypeBase();
      const nameTok = check('IDENT')
        ? advance()
        : { type: 'IDENT' as const, value: `param${params.length}`, line: peek().line, column: peek().column };
      const dims = parseArrayDims();
      // Decay array param int a[] into pointer int* a
      const finalType: TypeSpec =
        dims.length > 0
          ? { ...pType, pointerDepth: pType.pointerDepth + 1, arrayDims: [] }
          : pType;
      params.push({ name: nameTok.value, type: finalType, loc: locOf(nameTok) });
    } while (match('PUNCT', ','));
    return params;
  };

  const parseVarDeclList = (baseType: TypeSpec, firstNameTok: Token, isGlobal: boolean): VarDeclStmt[] => {
    const decls: VarDeclStmt[] = [];

    const parseSingle = (nameTok: Token, extraLevels: { isConst: boolean }[]): VarDeclStmt => {
      const dims = parseArrayDims();
      const combinedLevels = [...(baseType.pointerLevels ?? []), ...extraLevels];
      const fullType: TypeSpec = {
        ...baseType,
        pointerDepth: baseType.pointerDepth + extraLevels.length,
        pointerLevels: combinedLevels,
        arrayDims: dims,
      };
      let init: Expr | undefined;
      let constructorArgs: Expr[] | undefined;

      if (match('OPERATOR', '=')) {
        init = parseInitializer();
      } else if (check('PUNCT', '(') && dims.length === 0 && fullType.pointerDepth === 0) {
        // C++ constructor call syntax: Box b(10);
        advance();
        constructorArgs = [];
        if (!check('PUNCT', ')')) {
          do {
            constructorArgs.push(parseExpression());
          } while (match('PUNCT', ','));
        }
        expect('PUNCT', ')');
      }

      return {
        kind: 'VarDeclStmt',
        name: nameTok.value,
        type: fullType,
        init,
        constructorArgs,
        isGlobal,
        loc: locOf(nameTok),
      };
    };

    decls.push(parseSingle(firstNameTok, []));

    while (match('PUNCT', ',')) {
      const extraLevels: { isConst: boolean }[] = [];
      while (match('OPERATOR', '*')) {
        let ptrC = false;
        while (match('KEYWORD', 'const')) ptrC = true;
        extraLevels.push({ isConst: ptrC });
      }
      const nextTok = expect('IDENT', undefined, 'Expected variable identifier');
      decls.push(parseSingle(nextTok, extraLevels));
    }

    expect('PUNCT', ';');
    return decls;
  };

  const parseInitializer = (): Expr => {
    if (check('PUNCT', '{')) {
      const openTok = advance();
      const elements: Expr[] = [];
      if (!check('PUNCT', '}')) {
        do {
          if (check('PUNCT', '}')) break;
          elements.push(parseInitializer());
        } while (match('PUNCT', ','));
      }
      expect('PUNCT', '}');
      return { kind: 'InitList', elements, loc: locOf(openTok) };
    }
    return parseAssignment();
  };

  const parseTopLevel = (): TopLevelDecl[] => {
    const decls: TopLevelDecl[] = [];
    while (!check('EOF')) {
      if (match('KEYWORD', 'using')) {
        expect('KEYWORD', 'namespace');
        expect('IDENT', 'std');
        expect('PUNCT', ';');
        continue;
      }

      if (match('KEYWORD', 'typedef')) {
        if (check('KEYWORD', 'struct') || check('KEYWORD', 'class')) {
          const st = parseStructOrClass();
          decls.push(st);
          continue;
        }
        const t = parseTypeBase();
        const alias = expect('IDENT');
        knownTypes.add(alias.value);
        expect('PUNCT', ';');
        void t;
        continue;
      }

      if (
        (check('KEYWORD', 'struct') || check('KEYWORD', 'class')) &&
        peek(1).type === 'IDENT' &&
        peek(2).value === '{'
      ) {
        decls.push(parseStructOrClass());
        continue;
      }

      const baseType = parseTypeBase();
      const nameTok = expect('IDENT', undefined, 'Expected function or variable name');

      if (match('PUNCT', '(')) {
        const params = parseParamList();
        expect('PUNCT', ')');
        if (match('PUNCT', ';')) {
          // Forward declaration
          continue;
        }
        const body = parseBlock();
        const fn: FunctionDecl = {
          kind: 'FunctionDecl',
          name: nameTok.value,
          returnType: baseType,
          params,
          body,
          loc: locOf(nameTok),
        };
        decls.push(fn);
      } else {
        const vars = parseVarDeclList(baseType, nameTok, true);
        decls.push(...vars);
      }
    }
    return decls;
  };

  const parseBlock = (): BlockStmt => {
    const openTok = expect('PUNCT', '{', "Expected '{'");
    const statements: Stmt[] = [];
    while (!check('PUNCT', '}') && !check('EOF')) {
      const s = parseStatement();
      if (Array.isArray(s)) {
        statements.push(...s);
      } else {
        statements.push(s);
      }
    }
    expect('PUNCT', '}', "Expected '}'");
    return { kind: 'BlockStmt', statements, loc: locOf(openTok) };
  };

  const parseStatement = (): Stmt | Stmt[] => {
    if (check('PUNCT', '{')) {
      return parseBlock();
    }
    if (check('PUNCT', ';')) {
      const t = advance();
      return { kind: 'EmptyStmt', loc: locOf(t) };
    }
    if (check('KEYWORD', 'if')) {
      return parseIf();
    }
    if (check('KEYWORD', 'while')) {
      return parseWhile();
    }
    if (check('KEYWORD', 'do')) {
      return parseDoWhile();
    }
    if (check('KEYWORD', 'for')) {
      return parseFor();
    }
    if (check('KEYWORD', 'return')) {
      const t = advance();
      let value: Expr | undefined;
      if (!check('PUNCT', ';')) {
        value = parseExpression();
      }
      expect('PUNCT', ';');
      return { kind: 'ReturnStmt', value, loc: locOf(t) };
    }
    if (check('KEYWORD', 'break')) {
      const t = advance();
      expect('PUNCT', ';');
      return { kind: 'BreakStmt', loc: locOf(t) };
    }
    if (check('KEYWORD', 'continue')) {
      const t = advance();
      expect('PUNCT', ';');
      return { kind: 'ContinueStmt', loc: locOf(t) };
    }

    if (isTypeStart()) {
      const baseType = parseTypeBase();
      const nameTok = expect('IDENT', undefined, 'Expected variable name');
      return parseVarDeclList(baseType, nameTok, false);
    }

    const expr = parseExpression();
    expect('PUNCT', ';', "Expected ';' after statement");
    return { kind: 'ExprStmt', expr, loc: expr.loc };
  };

  const parseIf = (): Stmt => {
    const tok = advance();
    expect('PUNCT', '(');
    const condition = parseExpression();
    expect('PUNCT', ')');
    const thenBranch = wrapSingleStmt(parseStatement());
    let elseBranch: Stmt | undefined;
    if (match('KEYWORD', 'else')) {
      elseBranch = wrapSingleStmt(parseStatement());
    }
    return { kind: 'IfStmt', condition, thenBranch, elseBranch, loc: locOf(tok) };
  };

  const parseWhile = (): Stmt => {
    const tok = advance();
    expect('PUNCT', '(');
    const condition = parseExpression();
    expect('PUNCT', ')');
    const body = wrapSingleStmt(parseStatement());
    return { kind: 'WhileStmt', condition, body, loc: locOf(tok) };
  };

  const parseDoWhile = (): Stmt => {
    const tok = advance();
    const body = wrapSingleStmt(parseStatement());
    expect('KEYWORD', 'while');
    expect('PUNCT', '(');
    const condition = parseExpression();
    expect('PUNCT', ')');
    expect('PUNCT', ';');
    return { kind: 'DoWhileStmt', body, condition, loc: locOf(tok) };
  };

  const parseFor = (): Stmt => {
    const tok = advance();
    expect('PUNCT', '(');
    let init: VarDeclStmt | ExprStmt | undefined;
    if (!check('PUNCT', ';')) {
      if (isTypeStart()) {
        const baseType = parseTypeBase();
        const nameTok = expect('IDENT');
        const list = parseVarDeclList(baseType, nameTok, false);
        init = list[0];
      } else {
        const e = parseExpression();
        expect('PUNCT', ';');
        init = { kind: 'ExprStmt', expr: e, loc: e.loc };
      }
    } else {
      advance();
    }

    let condition: Expr | undefined;
    if (!check('PUNCT', ';')) {
      condition = parseExpression();
    }
    expect('PUNCT', ';');

    let update: Expr | undefined;
    if (!check('PUNCT', ')')) {
      update = parseExpression();
    }
    expect('PUNCT', ')');

    const body = wrapSingleStmt(parseStatement());
    return { kind: 'ForStmt', init, condition, update, body, loc: locOf(tok) };
  };

  const wrapSingleStmt = (s: Stmt | Stmt[]): Stmt => {
    if (Array.isArray(s)) {
      return { kind: 'BlockStmt', statements: s, loc: s[0]?.loc ?? { line: 1, column: 1 } };
    }
    return s;
  };

  const parseExpression = (): Expr => {
    return parseAssignment();
  };

  const parseAssignment = (): Expr => {
    const left = parseLogicalOr();
    const t = peek();
    if (
      t.type === 'OPERATOR' &&
      (t.value === '=' ||
        t.value === '+=' ||
        t.value === '-=' ||
        t.value === '*=' ||
        t.value === '/=' ||
        t.value === '%=')
    ) {
      advance();
      const right = parseAssignment();
      return { kind: 'Assign', op: t.value, target: left, value: right, loc: locOf(t) };
    }
    return left;
  };

  const parseLogicalOr = (): Expr => {
    let expr = parseLogicalAnd();
    while (match('OPERATOR', '||')) {
      const right = parseLogicalAnd();
      expr = { kind: 'Binary', op: '||', left: expr, right, loc: expr.loc };
    }
    return expr;
  };

  const parseLogicalAnd = (): Expr => {
    let expr = parseEquality();
    while (match('OPERATOR', '&&')) {
      const right = parseEquality();
      expr = { kind: 'Binary', op: '&&', left: expr, right, loc: expr.loc };
    }
    return expr;
  };

  const parseEquality = (): Expr => {
    let expr = parseRelational();
    while (check('OPERATOR', '==') || check('OPERATOR', '!=')) {
      const op = advance().value;
      const right = parseRelational();
      expr = { kind: 'Binary', op, left: expr, right, loc: expr.loc };
    }
    return expr;
  };

  const parseRelational = (): Expr => {
    let expr = parseShiftOrCout();
    while (
      check('OPERATOR', '<') ||
      check('OPERATOR', '>') ||
      check('OPERATOR', '<=') ||
      check('OPERATOR', '>=')
    ) {
      const op = advance().value;
      const right = parseShiftOrCout();
      expr = { kind: 'Binary', op, left: expr, right, loc: expr.loc };
    }
    return expr;
  };

  const parseShiftOrCout = (): Expr => {
    let expr = parseAdditive();
    if (
      expr.kind === 'Ident' &&
      (expr.name === 'cout' || expr.name === 'std::cout') &&
      check('OPERATOR', '<<')
    ) {
      const items: Expr[] = [];
      while (match('OPERATOR', '<<')) {
        items.push(parseAdditive());
      }
      return { kind: 'CoutChain', items, loc: expr.loc };
    }
    while (check('OPERATOR', '<<') || check('OPERATOR', '>>')) {
      const op = advance().value;
      const right = parseAdditive();
      expr = { kind: 'Binary', op, left: expr, right, loc: expr.loc };
    }
    return expr;
  };

  const parseAdditive = (): Expr => {
    let expr = parseMultiplicative();
    while (check('OPERATOR', '+') || check('OPERATOR', '-')) {
      const op = advance().value;
      const right = parseMultiplicative();
      expr = { kind: 'Binary', op, left: expr, right, loc: expr.loc };
    }
    return expr;
  };

  const parseMultiplicative = (): Expr => {
    let expr = parseUnary();
    while (check('OPERATOR', '*') || check('OPERATOR', '/') || check('OPERATOR', '%')) {
      const op = advance().value;
      const right = parseUnary();
      expr = { kind: 'Binary', op, left: expr, right, loc: expr.loc };
    }
    return expr;
  };

  const parseUnary = (): Expr => {
    const t = peek();

    // C-style cast: (type) expr
    if (check('PUNCT', '(') && isTypeStart(1)) {
      const openTok = advance();
      const targetType = parseTypeBase();
      expect('PUNCT', ')');
      const expr = parseUnary();
      return { kind: 'Cast', targetType, expr, loc: locOf(openTok) };
    }

    if (match('KEYWORD', 'sizeof')) {
      expect('PUNCT', '(');
      if (isTypeStart()) {
        const targetType = parseTypeBase();
        expect('PUNCT', ')');
        return { kind: 'Sizeof', targetType, loc: locOf(t) };
      } else {
        const expr = parseExpression();
        expect('PUNCT', ')');
        return { kind: 'Sizeof', expr, loc: locOf(t) };
      }
    }

    if (match('KEYWORD', 'new')) {
      const targetType = parseTypeBase();
      let arraySize: Expr | undefined;
      let constructorArgs: Expr[] | undefined;
      if (match('PUNCT', '[')) {
        arraySize = parseExpression();
        expect('PUNCT', ']');
      } else if (match('PUNCT', '(')) {
        constructorArgs = [];
        if (!check('PUNCT', ')')) {
          do {
            constructorArgs.push(parseExpression());
          } while (match('PUNCT', ','));
        }
        expect('PUNCT', ')');
      }
      return { kind: 'New', targetType, arraySize, constructorArgs, loc: locOf(t) };
    }

    if (match('KEYWORD', 'delete')) {
      let isArray = false;
      if (match('PUNCT', '[')) {
        expect('PUNCT', ']');
        isArray = true;
      }
      const target = parseUnary();
      return { kind: 'Delete', target, isArray, loc: locOf(t) };
    }

    if (
      t.type === 'OPERATOR' &&
      (t.value === '+' ||
        t.value === '-' ||
        t.value === '!' ||
        t.value === '&' ||
        t.value === '*' ||
        t.value === '++' ||
        t.value === '--')
    ) {
      advance();
      const operand = parseUnary();
      return { kind: 'Unary', op: t.value, operand, isPostfix: false, loc: locOf(t) };
    }

    return parsePostfix();
  };

  const parsePostfix = (): Expr => {
    let expr = parsePrimary();

    while (true) {
      if (match('PUNCT', '(')) {
        if (expr.kind !== 'Ident') {
          throw new ParseError('Only direct function or method calls are supported', expr.loc.line, expr.loc.column);
        }
        const args: Expr[] = [];
        if (!check('PUNCT', ')')) {
          do {
            args.push(parseExpression());
          } while (match('PUNCT', ','));
        }
        expect('PUNCT', ')');
        expr = { kind: 'Call', callee: expr.name, args, loc: expr.loc };
      } else if (match('PUNCT', '[')) {
        const index = parseExpression();
        expect('PUNCT', ']');
        expr = { kind: 'Subscript', object: expr, index, loc: expr.loc };
      } else if (match('OPERATOR', '.') || match('OPERATOR', '->')) {
        const isArrow = tokens[pos - 1].value === '->';
        const memberTok = expect('IDENT', undefined, 'Expected member name');
        // Handle method call obj.method(...)
        if (match('PUNCT', '(')) {
          const args: Expr[] = [];
          if (!check('PUNCT', ')')) {
            do {
              args.push(parseExpression());
            } while (match('PUNCT', ','));
          }
          expect('PUNCT', ')');
          // Encode method call cleanly
          expr = {
            kind: 'Call',
            callee: `__method__:${isArrow ? 'arrow' : 'dot'}:${memberTok.value}`,
            args: [expr, ...args],
            loc: expr.loc,
          };
        } else {
          expr = { kind: 'Member', object: expr, member: memberTok.value, isArrow, loc: expr.loc };
        }
      } else if (check('OPERATOR', '++') || check('OPERATOR', '--')) {
        const opTok = advance();
        expr = { kind: 'Unary', op: opTok.value, operand: expr, isPostfix: true, loc: locOf(opTok) };
      } else {
        break;
      }
    }

    return expr;
  };

  const parsePrimary = (): Expr => {
    const t = peek();

    if (t.type === 'NUMBER') {
      advance();
      const val = t.value.startsWith('0x') || t.value.startsWith('0X')
        ? parseInt(t.value, 16)
        : parseInt(t.value, 10);
      return { kind: 'NumberLiteral', value: val, isFloat: false, loc: locOf(t) };
    }

    if (t.type === 'FLOAT') {
      advance();
      return { kind: 'NumberLiteral', value: parseFloat(t.value), isFloat: true, loc: locOf(t) };
    }

    if (t.type === 'CHAR') {
      advance();
      return {
        kind: 'CharLiteral',
        value: t.value.charCodeAt(0),
        char: t.value,
        loc: locOf(t),
      };
    }

    if (t.type === 'STRING') {
      advance();
      return { kind: 'StringLiteral', value: t.value, loc: locOf(t) };
    }

    if (match('KEYWORD', 'true')) {
      return { kind: 'BoolLiteral', value: true, loc: locOf(t) };
    }
    if (match('KEYWORD', 'false')) {
      return { kind: 'BoolLiteral', value: false, loc: locOf(t) };
    }
    if (match('KEYWORD', 'NULL') || match('KEYWORD', 'nullptr')) {
      return { kind: 'NullLiteral', loc: locOf(t) };
    }

    if (t.type === 'IDENT') {
      advance();
      // Support std::cout, std::endl, etc.
      if (match('OPERATOR', '::')) {
        const member = expect('IDENT');
        return { kind: 'Ident', name: `${t.value}::${member.value}`, loc: locOf(t) };
      }
      return { kind: 'Ident', name: t.value, loc: locOf(t) };
    }

    if (match('PUNCT', '(')) {
      const expr = parseExpression();
      expect('PUNCT', ')', "Expected ')'");
      return expr;
    }

    throw new ParseError(
      `Unexpected token '${t.value || 'EOF'}'`,
      t.line,
      t.column
    );
  };

  const decls = parseTopLevel();
  return { kind: 'Program', decls, includes: lexResult.includes };
}
