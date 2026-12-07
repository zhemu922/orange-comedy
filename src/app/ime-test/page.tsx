"use client";

/**
 * Isolation page (no workspace shell) to compare native vs app inputs under Edge IME.
 * Open: http://127.0.0.1:3001/ime-test
 * Bare static (no React/CSS): http://127.0.0.1:3001/ime-bare.html
 */
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useRef, useState } from "react";

export default function ImeTestPage() {
  const [controlled, setControlled] = useState("");
  const [editableText, setEditableText] = useState("");
  const [appTextarea, setAppTextarea] = useState("");
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || host.dataset.ready === "1") return;
    host.dataset.ready = "1";
    const el = document.createElement("textarea");
    el.rows = 3;
    el.spellcheck = false;
    el.setAttribute("writingsuggestions", "off");
    el.dataset.testid = "imperative-textarea";
    el.style.width = "100%";
    el.style.fontSize = "16px";
    el.style.marginBottom = "20px";
    host.appendChild(el);
  }, []);

  return (
    <main style={{ maxWidth: 640, margin: "40px auto", padding: 24, fontFamily: "sans-serif" }}>
      <h1 style={{ fontSize: 20, marginBottom: 8 }}>IME 诊断页（无工作区壳）</h1>
      <p style={{ color: "#666", marginBottom: 12 }}>
        对照：纯静态页{" "}
        <a href="/ime-bare.html" target="_blank" rel="noreferrer">
          /ime-bare.html
        </a>
        （无 React、无站点 CSS）。
      </p>
      <p style={{ color: "#666", marginBottom: 24 }}>
        若只有 React 里的 textarea 不行、静态页可以 → 绕开 textarea。若静态页也不行 →
        Edge/本机问题。
      </p>

      <label style={{ display: "block", marginBottom: 8 }}>1. 原生 input（无 React 状态）</label>
      <input
        data-testid="native-input"
        style={{ width: "100%", height: 36, marginBottom: 20, fontSize: 16 }}
      />

      <label style={{ display: "block", marginBottom: 8 }}>2. 原生 textarea（React JSX）</label>
      <textarea
        data-testid="native-textarea"
        rows={3}
        spellCheck={false}
        {...{ writingsuggestions: "off" }}
        style={{ width: "100%", marginBottom: 20, fontSize: 16 }}
      />

      <label style={{ display: "block", marginBottom: 8 }}>3. 项目 Input（受控 value）</label>
      <Input
        data-testid="app-input-controlled"
        value={controlled}
        onChange={(event) => setControlled(event.target.value)}
      />
      <p style={{ marginTop: 8, marginBottom: 20 }}>受控值：{controlled || "（空）"}</p>

      <label style={{ display: "block", marginBottom: 8 }}>4. 项目 Input（非受控）</label>
      <Input data-testid="app-input-uncontrolled" name="uncontrolled" />

      <label style={{ display: "block", marginTop: 20, marginBottom: 8 }}>
        5. document.createElement(&apos;textarea&apos;)（绕过 React 属性）
      </label>
      <div ref={hostRef} />

      <label style={{ display: "block", marginBottom: 8 }}>6. contenteditable（替代方案）</label>
      <div
        data-testid="native-contenteditable"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        {...{ writingsuggestions: "off" }}
        style={{
          width: "100%",
          minHeight: 72,
          marginBottom: 8,
          padding: 8,
          border: "1px solid #333",
          fontSize: 16,
          whiteSpace: "pre-wrap",
        }}
        onInput={(event) => setEditableText(event.currentTarget.textContent ?? "")}
      />
      <p style={{ marginBottom: 20 }}>值：{editableText || "（空）"}</p>

      <label style={{ display: "block", marginBottom: 8 }}>
        8. 项目 Textarea（contenteditable 实现，聊天同款）
      </label>
      <Textarea
        data-testid="app-textarea"
        value={appTextarea}
        onChange={(event) => setAppTextarea(event.target.value)}
        placeholder="在此输入中文"
        rows={3}
      />
      <p style={{ marginTop: 8, marginBottom: 20 }}>值：{appTextarea || "（空）"}</p>

      <label style={{ display: "block", marginBottom: 8 }}>
        7. iframe srcdoc 内 textarea（隔绝父页 CSS）
      </label>
      <iframe
        title="ime-iframe"
        data-testid="ime-iframe"
        style={{ width: "100%", height: 120, border: "1px solid #999", marginBottom: 20 }}
        srcDoc={`<!doctype html><html><body style="margin:8px;font:16px sans-serif">
<textarea id="t" rows="3" writingsuggestions="off" spellcheck="false" style="width:100%;font-size:16px"></textarea>
</body></html>`}
      />
    </main>
  );
}
