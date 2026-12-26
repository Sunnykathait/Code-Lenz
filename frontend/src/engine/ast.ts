export interface SourceLoc {
  line: number;
  column: number;
}

export interface PointerLevel {
  isConst: boolean;
}

export interface TypeSpec {
  base: string; // 'int' | 'char' | 'float' | 'double' | 'bool' | 'short' | 'long' | 'void' | struct/class name
  pointerDepth: number;
  pointerLevels?: PointerLevel[]; // ordered inner-to-outer: e.g. int * const * -> [{isConst:true}, {isConst:false}]
  arrayDims: number[]; // e.g., [4] or [2, 3], or [-1] for unsized char str[] = "abc"
  isConst?: boolean;
  isReference?: boolean;
  storageClass?: 'auto' | 'static' | 'extern' | 'register';
  isUnsigned?: boolean;
  isStruct?: boolean;
  isClass?: boolean;
}

export interface ParamDecl {
  name: string;
  type: TypeSpec;
  loc: SourceLoc;
}

export interface StructFieldDecl {
  name: string;
  type: TypeSpec;
  loc: SourceLoc;
}

export interface MethodDecl {
  name: string;
  isConstructor: boolean;
  isDestructor: boolean;
  returnType: TypeSpec;
  params: ParamDecl[];
  body: BlockStmt;
  loc: SourceLoc;
}

export interface StructDecl {
  kind: 'StructDecl';
  name: string;
  isClass: boolean;
  fields: StructFieldDecl[];
  methods: MethodDecl[];
  loc: SourceLoc;
}

export interface FunctionDecl {
  kind: 'FunctionDecl';
  name: string;
  returnType: TypeSpec;
  params: ParamDecl[];
  body: BlockStmt;
  loc: SourceLoc;
}

export interface VarDeclStmt {
  kind: 'VarDeclStmt';
  name: string;
  type: TypeSpec;
  init?: Expr;
  constructorArgs?: Expr[]; // e.g. Box b(10);
  isGlobal?: boolean;
  loc: SourceLoc;
}

export type TopLevelDecl = FunctionDecl | StructDecl | VarDeclStmt;

export interface ProgramAST {
  kind: 'Program';
  decls: TopLevelDecl[];
  includes: string[];
}

export interface BlockStmt {
  kind: 'BlockStmt';
  statements: Stmt[];
  loc: SourceLoc;
}

export interface ExprStmt {
  kind: 'ExprStmt';
  expr: Expr;
  loc: SourceLoc;
}

export interface IfStmt {
  kind: 'IfStmt';
  condition: Expr;
  thenBranch: Stmt;
  elseBranch?: Stmt;
  loc: SourceLoc;
}

export interface WhileStmt {
  kind: 'WhileStmt';
  condition: Expr;
  body: Stmt;
  loc: SourceLoc;
}

export interface DoWhileStmt {
  kind: 'DoWhileStmt';
  body: Stmt;
  condition: Expr;
  loc: SourceLoc;
}

export interface ForStmt {
  kind: 'ForStmt';
  init?: VarDeclStmt | ExprStmt;
  condition?: Expr;
  update?: Expr;
  body: Stmt;
  loc: SourceLoc;
}

export interface ReturnStmt {
  kind: 'ReturnStmt';
  value?: Expr;
  loc: SourceLoc;
}

export interface BreakStmt {
  kind: 'BreakStmt';
  loc: SourceLoc;
}

export interface ContinueStmt {
  kind: 'ContinueStmt';
  loc: SourceLoc;
}

export interface EmptyStmt {
  kind: 'EmptyStmt';
  loc: SourceLoc;
}

export type Stmt =
  | BlockStmt
  | VarDeclStmt
  | ExprStmt
  | IfStmt
  | WhileStmt
  | DoWhileStmt
  | ForStmt
  | ReturnStmt
  | BreakStmt
  | ContinueStmt
  | EmptyStmt;

export type Expr =
  | NumberLiteralExpr
  | CharLiteralExpr
  | StringLiteralExpr
  | BoolLiteralExpr
  | NullLiteralExpr
  | IdentExpr
  | BinaryExpr
  | UnaryExpr
  | AssignExpr
  | CallExpr
  | SubscriptExpr
  | MemberExpr
  | CastExpr
  | SizeofExpr
  | NewExpr
  | DeleteExpr
  | InitListExpr
  | CoutChainExpr;

export interface NumberLiteralExpr {
  kind: 'NumberLiteral';
  value: number;
  isFloat: boolean;
  loc: SourceLoc;
}

export interface CharLiteralExpr {
  kind: 'CharLiteral';
  value: number; // ASCII code
  char: string;
  loc: SourceLoc;
}

export interface StringLiteralExpr {
  kind: 'StringLiteral';
  value: string;
  loc: SourceLoc;
}

export interface BoolLiteralExpr {
  kind: 'BoolLiteral';
  value: boolean;
  loc: SourceLoc;
}

export interface NullLiteralExpr {
  kind: 'NullLiteral';
  loc: SourceLoc;
}

export interface IdentExpr {
  kind: 'Ident';
  name: string;
  loc: SourceLoc;
}

export interface BinaryExpr {
  kind: 'Binary';
  op: string;
  left: Expr;
  right: Expr;
  loc: SourceLoc;
}

export interface UnaryExpr {
  kind: 'Unary';
  op: string;
  operand: Expr;
  isPostfix?: boolean;
  loc: SourceLoc;
}

export interface AssignExpr {
  kind: 'Assign';
  op: string; // '=', '+=', '-=', '*=', '/=', '%='
  target: Expr;
  value: Expr;
  loc: SourceLoc;
}

export interface CallExpr {
  kind: 'Call';
  callee: string;
  args: Expr[];
  loc: SourceLoc;
}

export interface SubscriptExpr {
  kind: 'Subscript';
  object: Expr;
  index: Expr;
  loc: SourceLoc;
}

export interface MemberExpr {
  kind: 'Member';
  object: Expr;
  member: string;
  isArrow: boolean;
  loc: SourceLoc;
}

export interface CastExpr {
  kind: 'Cast';
  targetType: TypeSpec;
  expr: Expr;
  loc: SourceLoc;
}

export interface SizeofExpr {
  kind: 'Sizeof';
  targetType?: TypeSpec;
  expr?: Expr;
  loc: SourceLoc;
}

export interface NewExpr {
  kind: 'New';
  targetType: TypeSpec;
  arraySize?: Expr;
  constructorArgs?: Expr[];
  loc: SourceLoc;
}

export interface DeleteExpr {
  kind: 'Delete';
  target: Expr;
  isArray: boolean;
  loc: SourceLoc;
}

export interface InitListExpr {
  kind: 'InitList';
  elements: Expr[];
  loc: SourceLoc;
}

export interface CoutChainExpr {
  kind: 'CoutChain';
  items: Expr[];
  loc: SourceLoc;
}
