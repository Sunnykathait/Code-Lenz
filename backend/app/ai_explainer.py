import json
import os
import re
from typing import Any, Dict, List, Optional

import httpx

from .models import SelectionExplainRequest, SelectionExplainResponse

_C_KEYWORDS = {
    "int", "char", "float", "double", "bool", "short", "long", "unsigned", "signed",
    "void", "size_t", "const", "static", "auto", "register", "extern", "volatile",
    "struct", "class", "union", "enum", "typedef", "if", "else", "for", "while", "do",
    "switch", "case", "default", "break", "continue", "return", "sizeof", "new", "delete",
    "public", "private", "protected", "using", "namespace", "std", "NULL", "nullptr",
    "true", "false", "printf", "scanf", "puts", "malloc", "calloc", "realloc", "free",
    "cout", "cin", "endl", "include", "define",
}


def _build_llm_prompt(req: SelectionExplainRequest) -> str:
    live_summary = [
        {
            "name": b.name,
            "type": b.type,
            "value": b.value,
            "region": b.region,
            "sizeBytes": b.size,
            "isPointer": b.isPointer,
            "pointerStatus": b.pointerStatus,
            "pointsTo": b.pointsToName,
            "isConst": b.isConst,
            "storageClass": b.storageClass,
        }
        for b in req.liveBlocks
    ]
    return (
        "You are CodeLenzs AI Help inside a C/C++ memory visualizer.\n"
        "The user selected ONLY a specific statement/expression in their program.\n"
        "RULES:\n"
        "1. Explain ONLY the selected statement/expression (do NOT explain unrelated lines).\n"
        "2. Use the FULL program code and live memory snapshot as context to conclude what this selected statement does inside THIS exact program (variable origins, memory regions: Stack/Heap/.data/.bss/.text, const/static rules, pointer targets, pass-by-value vs reference vs pointer effects).\n"
        "3. Never fabricate variable values or addresses not present in the context.\n"
        "4. Respond strictly as JSON with keys: statementKind (short 2-4 word label), summary (1-2 simple sentences explaining the selected statement itself), programConclusion (2-3 crisp sentences concluding its effect using the current program context), memoryImpact (1 concise sentence about Stack/Heap/Global/register effect).\n\n"
        f"Language: {req.language.upper()}\n"
        f"Selected Lines: {req.startLine}-{req.endLine}\n"
        f"Active Function: {req.activeFunction or 'unknown'}\n"
        f"Selected Code:\n```\n{req.selectedText}\n```\n\n"
        f"Full Program Context:\n```\n{req.code}\n```\n\n"
        f"Live Memory Snapshot:\n{json.dumps(live_summary)}\n"
    )


def _extract_json_block(text: str) -> Optional[Dict[str, Any]]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                return None
    return None


def _try_gemini(req: SelectionExplainRequest, api_key: str) -> Optional[SelectionExplainResponse]:
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"parts": [{"text": _build_llm_prompt(req)}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 420},
    }
    try:
        res = httpx.post(url, json=payload, timeout=8.0)
        if res.status_code != 200:
            return None
        data = res.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = _extract_json_block(text)
        if not parsed:
            return None
        return _to_response(req, parsed, source="ai-llm", provider="Gemini")
    except Exception:
        return None


def _try_openai(req: SelectionExplainRequest, api_key: str) -> Optional[SelectionExplainResponse]:
    url = "https://api.openai.com/v1/chat/completions"
    payload = {
        "model": "gpt-4o-mini",
        "temperature": 0.2,
        "max_tokens": 420,
        "messages": [
            {"role": "system", "content": "Respond only with valid JSON matching the requested keys."},
            {"role": "user", "content": _build_llm_prompt(req)},
        ],
    }
    try:
        res = httpx.post(
            url,
            headers={"Authorization": f"Bearer {api_key}"},
            json=payload,
            timeout=8.0,
        )
        if res.status_code != 200:
            return None
        data = res.json()
        text = data["choices"][0]["message"]["content"]
        parsed = _extract_json_block(text)
        if not parsed:
            return None
        return _to_response(req, parsed, source="ai-llm", provider="OpenAI")
    except Exception:
        return None


def _find_referenced_symbols(req: SelectionExplainRequest) -> List[str]:
    stripped = re.sub(r"//.*|/\*[\s\S]*?\*/|\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'", " ", req.selectedText)
    idents = re.findall(r"\b[A-Za-z_]\w*\b", stripped)
    seen: List[str] = []
    for ident in idents:
        if ident not in _C_KEYWORDS and ident not in seen:
            seen.append(ident)
    return seen


def _to_response(
    req: SelectionExplainRequest,
    parsed: Dict[str, Any],
    source: str,
    provider: Optional[str],
) -> SelectionExplainResponse:
    return SelectionExplainResponse(
        selectedText=req.selectedText.strip(),
        statementKind=str(parsed.get("statementKind") or "Selected Statement"),
        summary=str(parsed.get("summary") or ""),
        programConclusion=str(parsed.get("programConclusion") or ""),
        memoryImpact=str(parsed.get("memoryImpact") or ""),
        referencedSymbols=_find_referenced_symbols(req),
        source=source,  # type: ignore[arg-type]
        provider=provider,
    )


def _local_context_fallback(req: SelectionExplainRequest) -> SelectionExplainResponse:
    sel = req.selectedText.strip()
    refs = _find_referenced_symbols(req)
    block_map = {b.name: b for b in req.liveBlocks}
    matched_blocks = [block_map[r] for r in refs if r in block_map]

    stmt_kind = "Selected Expression / Statement"
    if re.search(r"\b(malloc|calloc|realloc|new)\b", sel):
        stmt_kind = "Heap Allocation"
    elif re.search(r"\b(free|delete)\b", sel):
        stmt_kind = "Heap Deallocation"
    elif re.search(r"\breturn\b", sel):
        stmt_kind = "Return Statement"
    elif re.search(r"\b(if|else|for|while|do)\b", sel):
        stmt_kind = "Control Flow"
    elif re.search(r"\b(printf|puts|cout|cin)\b", sel):
        stmt_kind = "I/O Statement"
    elif "=" in sel and not re.search(r"(==|!=|<=|>=)", sel):
        stmt_kind = "Declaration / Assignment"
    elif re.search(r"\b[A-Za-z_]\w*\s*\(", sel):
        stmt_kind = "Function Call"

    if matched_blocks:
        ctx_desc = "; ".join(
            f"{b.name} ({b.type} in {b.region.upper()}, value={b.value}"
            + (f" -> {b.pointsToName}" if b.pointsToName else "")
            + ")"
            for b in matched_blocks[:4]
        )
        conclusion = f"Within this program, the selected statement interacts with: {ctx_desc}."
        regions = sorted({b.region.upper() for b in matched_blocks})
        mem_impact = f"Touches {', '.join(regions)} storage in the current program."
    else:
        conclusion = (
            f"Evaluates `{sel}` on line {req.startLine}"
            + (f" inside {req.activeFunction}()." if req.activeFunction else " in the current program.")
        )
        mem_impact = "No active live block matched for this selection yet."

    return SelectionExplainResponse(
        selectedText=sel,
        statementKind=stmt_kind,
        summary=f"Inspecting only `{sel}` (lines {req.startLine}-{req.endLine}).",
        programConclusion=conclusion,
        memoryImpact=mem_impact,
        referencedSymbols=refs,
        source="context-analyzer",
        provider=None,
    )


def explain_selection_with_ai(req: SelectionExplainRequest) -> SelectionExplainResponse:
    gemini_key = os.environ.get("CODELENZS_GEMINI_KEY") or os.environ.get("GEMINI_API_KEY")
    if gemini_key:
        ai_res = _try_gemini(req, gemini_key)
        if ai_res is not None:
            return ai_res

    openai_key = os.environ.get("CODELENZS_OPENAI_KEY") or os.environ.get("OPENAI_API_KEY")
    if openai_key:
        ai_res = _try_openai(req, openai_key)
        if ai_res is not None:
            return ai_res

    return _local_context_fallback(req)
