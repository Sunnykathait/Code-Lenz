from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] in ("ok", "degraded")
    assert "security_notice" in data


def test_real_c_execution_trace():
    code = """#include <stdio.h>

int global_val = 100;

int add(int a, int b) {
    int sum = a + b;
    return sum;
}

int main() {
    int x = 10;
    int y = 20;
    int *p = &x;
    *p = 50;
    int total = add(x, y);
    printf("total=%d\\n", total);
    return 0;
}
"""
    res = client.post("/api/execute", json={"code": code, "language": "c"})
    assert res.status_code == 200
    data = res.json()
    assert data["compileError"] is None
    assert data["engine"] == "backend"
    assert data["assemblySourceMode"] == "real-compiler"
    assert len(data["steps"]) >= 5
    assert len(data["lineAssemblyMap"]) >= 3

    # Verify the step before final exit has real registers, console output, and local x
    pre_exit_step = data["steps"][-2]
    assert pre_exit_step["registersAvailable"] is True
    assert any(r["name"] == "RSP" and r["isAvailable"] for r in pre_exit_step["registers"])
    assert "total=70" in pre_exit_step["consoleOutput"]

    # Verify real memory blocks were captured with non-simulated flag
    assert any(b["name"] == "x" and b["isSimulated"] is False for b in pre_exit_step["blocks"])

    # Verify the final step advances past return 0 to closing `}` and empties the entire Stack
    last_step = data["steps"][-1]
    assert last_step["callStack"] == []
    assert [b for b in last_step["blocks"] if b["region"] == "stack"] == []
    assert "total=70" in last_step["consoleOutput"]


def test_compile_error_reporting():
    bad_code = """int main() {
    int x = 10
    return 0;
}"""
    res = client.post("/api/execute", json={"code": bad_code, "language": "c"})
    assert res.status_code == 200
    data = res.json()
    assert data["compileError"] is not None
    assert data["compileError"]["type"] == "compile"
    assert data["compileError"]["line"] is not None


def test_live_syntax_check_endpoint():
    bad_const = """#include <stdio.h>
int main() {
    const int a = 10;
    a = 20;
    return 0;
}
"""
    res = client.post("/api/check", json={"code": bad_const, "language": "c"})
    assert res.status_code == 200
    data = res.json()
    assert data["ok"] is False
    assert any("read-only" in d["message"] for d in data["diagnostics"])

    good_cpp = """#include <iostream>
int main() {
    std::cout << "ok" << std::endl;
    return 0;
}
"""
    res_cpp = client.post("/api/check", json={"code": good_cpp, "language": "cpp"})
    assert res_cpp.status_code == 200
    assert res_cpp.json()["ok"] is True


def test_real_cpp_and_heap_trace():
    code = """#include <iostream>
#include <cstdlib>

int main() {
    int *p = (int *)std::malloc(sizeof(int));
    *p = 42;
    std::cout << "val=" << *p << std::endl;
    std::free(p);
    return 0;
}
"""
    res = client.post("/api/execute", json={"code": code, "language": "cpp"})
    assert res.status_code == 200
    data = res.json()
    assert data["compileError"] is None
    assert data["language"] == "cpp"
    assert len(data["steps"]) >= 4
    assert any("val=42" in s["consoleOutput"] for s in data["steps"])
    assert any(
        any(b["region"] == "heap" for b in s["blocks"])
        for s in data["steps"]
    )


def test_explain_selection_endpoint():
    code = """#include <stdio.h>
int main() {
    int a = 10;
    int *p = &a;
    *p = 50;
    return 0;
}"""
    res = client.post(
        "/api/explain-selection",
        json={
            "code": code,
            "language": "c",
            "selectedText": "*p = 50;",
            "startLine": 5,
            "endLine": 5,
            "activeFunction": "main",
            "liveBlocks": [
                {
                    "name": "a",
                    "type": "int",
                    "value": "10",
                    "region": "stack",
                    "size": 4,
                    "isPointer": False,
                },
                {
                    "name": "p",
                    "type": "int *",
                    "value": "0x7ffeffec",
                    "region": "stack",
                    "size": 8,
                    "isPointer": True,
                    "pointerStatus": "valid",
                    "pointsToName": "a",
                },
            ],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["selectedText"] == "*p = 50;"
    assert "p" in data["referencedSymbols"]
    assert "p" in data["programConclusion"]


def test_rate_limiting_when_enabled(monkeypatch):
    from app import main as main_module

    monkeypatch.setattr(
        main_module,
        "config",
        type(main_module.config)(rate_limit_per_min=2),
    )
    main_module._rate_buckets.clear()

    payload = {"code": "int main() { return 0; }", "language": "c"}
    assert client.post("/api/check", json=payload).status_code == 200
    assert client.post("/api/check", json=payload).status_code == 200
    res_limited = client.post("/api/check", json=payload)
    assert res_limited.status_code == 429
    main_module._rate_buckets.clear()


