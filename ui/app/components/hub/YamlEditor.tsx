"use client";

import dynamic from "next/dynamic";
import { yaml } from "@codemirror/lang-yaml";
import { oneDark } from "@codemirror/theme-one-dark";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), { ssr: false });

interface YamlEditorProps {
  value: string;
  onChange: (value: string) => void;
  height?: string;
}

export function YamlEditor({ value, onChange, height = "400px" }: YamlEditorProps) {
  return (
    <div className="rounded-xl overflow-hidden border border-zinc-700 text-xs font-mono">
      <CodeMirror
        value={value}
        height={height}
        extensions={[yaml()]}
        theme={oneDark}
        onChange={onChange}
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          autocompletion: true,
          highlightActiveLine: true,
        }}
      />
    </div>
  );
}
