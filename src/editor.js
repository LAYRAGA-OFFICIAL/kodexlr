import { basicSetup } from "codemirror";
import { EditorView } from "@codemirror/view";
import { EditorState, Compartment } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { MergeView } from "@codemirror/merge";

const langComp = new Compartment();

export function detectLangName(path = "") {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  const map = {
    rs: "Rust",
    js: "JavaScript",
    mjs: "JavaScript",
    ts: "TypeScript",
    jsx: "JavaScript",
    tsx: "TypeScript",
    html: "HTML",
    css: "CSS",
    php: "PHP",
    py: "Python",
    sql: "SQL",
    json: "JSON",
    md: "Markdown",
  };
  return map[ext] || "Plain Text";
}

async function loadLangExtension(path = "") {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  switch (ext) {
    case "rs":
      return (await import("@codemirror/lang-rust")).rust();
    case "js":
    case "mjs":
    case "jsx":
      return (await import("@codemirror/lang-javascript")).javascript({ jsx: true });
    case "ts":
    case "tsx":
      return (await import("@codemirror/lang-javascript")).javascript({ typescript: true, jsx: true });
    case "html":
      return (await import("@codemirror/lang-html")).html();
    case "css":
      return (await import("@codemirror/lang-css")).css();
    case "php":
      return (await import("@codemirror/lang-php")).php();
    case "py":
      return (await import("@codemirror/lang-python")).python();
    case "sql":
      return (await import("@codemirror/lang-sql")).sql();
    case "json":
      return (await import("@codemirror/lang-json")).json();
    case "md":
      return (await import("@codemirror/lang-markdown")).markdown();
    default:
      return [];
  }
}

export class KodexEditor {
  constructor(host, { onChange, onCursor }) {
    this.view = new EditorView({
      state: EditorState.create({
        doc: "",
        extensions: [
          basicSetup,
          oneDark,
          langComp.of([]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChange?.(update.state.doc.toString());
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const line = update.state.doc.lineAt(head);
              onCursor?.(line.number, head - line.from + 1);
            }
          }),
        ],
      }),
      parent: host,
    });
    this.mergeView = null;
  }

  getValue() {
    return this.view.state.doc.toString();
  }

  async setDocument(path, content) {
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: content },
      selection: { anchor: 0 },
    });
    const ext = await loadLangExtension(path);
    this.view.dispatch({ effects: langComp.reconfigure(ext) });
  }

  showDiff(container, originalText, modifiedText) {
    container.innerHTML = "";
    this.mergeView = new MergeView({
      a: { doc: originalText, extensions: [basicSetup, oneDark, EditorView.editable.of(false)] },
      b: { doc: modifiedText, extensions: [basicSetup, oneDark, EditorView.editable.of(false)] },
      parent: container,
    });
  }

  closeDiff(container) {
    if (this.mergeView) {
      this.mergeView.destroy();
      this.mergeView = null;
    }
    container.innerHTML = "";
  }
}
