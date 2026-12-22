import { basicSetup } from "codemirror";
import { EditorView, keymap } from "@codemirror/view";
import { EditorState, Compartment } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { MergeView } from "@codemirror/merge";
import { autocompletion, snippetCompletion } from "@codemirror/autocomplete";
import { toggleComment, indentMore, indentLess } from "@codemirror/commands";

const langComp = new Compartment();
const wrapComp = new Compartment();
const compComp = new Compartment();

const LANG_MAP = {
  rs: "Rust",
  js: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  ts: "TypeScript",
  jsx: "JSX",
  tsx: "TSX",
  html: "HTML",
  htm: "HTML",
  xml: "XML",
  svg: "SVG",
  vue: "Vue",
  svelte: "Svelte",
  css: "CSS",
  scss: "CSS",
  php: "PHP",
  py: "Python",
  sql: "SQL",
  json: "JSON",
  md: "Markdown",
  yaml: "YAML",
  yml: "YAML",
  toml: "TOML",
  sh: "Shell",
  bat: "Batch",
  ps1: "PowerShell",
  c: "C",
  cpp: "C++",
  java: "Java",
  go: "Go",
};

export function detectLangName(path = "") {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  return LANG_MAP[ext] || "Plain Text";
}

const SNIPPETS = {
  html: [
    snippetCompletion('<!DOCTYPE html>\n<html lang="id">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${1:Judul}</title>\n</head>\n<body>\n  ${2}\n</body>\n</html>', { label: "!", detail: "HTML5 Boilerplate", type: "keyword" }),
    snippetCompletion("<html>\n  <head>\n    <title>${1:Judul}</title>\n  </head>\n  <body>\n    ${2}\n  </body>\n</html>", { label: "html", detail: "Tag <html>...</html>", type: "keyword" }),
    snippetCompletion("<div>\n  ${1}\n</div>", { label: "div", detail: "Tag <div>...</div>", type: "keyword" }),
    snippetCompletion("<section class=\"${1}\">\n  ${2}\n</section>", { label: "section", detail: "Tag <section>", type: "keyword" }),
    snippetCompletion("<header>\n  ${1}\n</header>", { label: "header", detail: "Tag <header>", type: "keyword" }),
    snippetCompletion("<footer>\n  ${1}\n</footer>", { label: "footer", detail: "Tag <footer>", type: "keyword" }),
    snippetCompletion("<nav>\n  ${1}\n</nav>", { label: "nav", detail: "Tag <nav>", type: "keyword" }),
    snippetCompletion("<main>\n  ${1}\n</main>", { label: "main", detail: "Tag <main>", type: "keyword" }),
    snippetCompletion("<p>${1}</p>", { label: "p", detail: "Paragraf <p>", type: "keyword" }),
    snippetCompletion("<h1>${1}</h1>", { label: "h1", detail: "Heading 1", type: "keyword" }),
    snippetCompletion("<h2>${1}</h2>", { label: "h2", detail: "Heading 2", type: "keyword" }),
    snippetCompletion("<h3>${1}</h3>", { label: "h3", detail: "Heading 3", type: "keyword" }),
    snippetCompletion("<span>${1}</span>", { label: "span", detail: "Tag <span>", type: "keyword" }),
    snippetCompletion('<a href="${1:#}">${2:Link}</a>', { label: "a", detail: "Anchor Link <a>", type: "keyword" }),
    snippetCompletion('<img src="${1}" alt="${2}" />', { label: "img", detail: "Gambar <img>", type: "keyword" }),
    snippetCompletion('<button type="${1:button}">${2:Klik}</button>', { label: "button", detail: "Tombol <button>", type: "keyword" }),
    snippetCompletion('<form action="${1}" method="${2:POST}">\n  ${3}\n</form>', { label: "form", detail: "Form <form>", type: "keyword" }),
    snippetCompletion('<input type="${1:text}" name="${2}" placeholder="${3}" />', { label: "input", detail: "Input <input>", type: "keyword" }),
    snippetCompletion("<ul>\n  <li>${1}</li>\n</ul>", { label: "ul", detail: "List <ul><li>", type: "keyword" }),
    snippetCompletion("<table>\n  <thead>\n    <tr><th>${1:Kolom}</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>${2:Data}</td></tr>\n  </tbody>\n</table>", { label: "table", detail: "Tabel lengkap", type: "keyword" }),
    snippetCompletion('<link rel="stylesheet" href="${1:style.css}" />', { label: "link", detail: "Link CSS", type: "keyword" }),
    snippetCompletion('<script src="${1:app.js}"></script>', { label: "script", detail: "Script JS", type: "keyword" }),
    snippetCompletion("<style>\n  ${1}\n</style>", { label: "style", detail: "Blok CSS <style>", type: "keyword" }),
  ],
  css: [
    snippetCompletion("display: flex;\nalign-items: ${1:center};\njustify-content: ${2:center};\ngap: ${3:8px};", { label: "flex", detail: "Flexbox center", type: "property" }),
    snippetCompletion("display: grid;\ngrid-template-columns: repeat(${1:3}, 1fr);\ngap: ${2:12px};", { label: "grid", detail: "CSS Grid", type: "property" }),
    snippetCompletion("* {\n  box-sizing: border-box;\n  margin: 0;\n  padding: 0;\n}", { label: "reset", detail: "CSS Reset", type: "keyword" }),
    snippetCompletion("@media (max-width: ${1:768px}) {\n  ${2}\n}", { label: "media", detail: "Media Query", type: "keyword" }),
    snippetCompletion(":root {\n  --${1:primary}: ${2:#007acc};\n}", { label: "root", detail: "CSS Variables", type: "keyword" }),
  ],
  js: [
    snippetCompletion("console.log(${1});", { label: "clg", detail: "console.log()", type: "function" }),
    snippetCompletion("function ${1:nama}(${2}) {\n  ${3}\n}", { label: "fn", detail: "Function", type: "keyword" }),
    snippetCompletion("const ${1:nama} = (${2}) => {\n  ${3}\n};", { label: "afn", detail: "Arrow Function", type: "keyword" }),
    snippetCompletion("if (${1:kondisi}) {\n  ${2}\n}", { label: "if", detail: "If block", type: "keyword" }),
    snippetCompletion("for (let ${1:i} = 0; ${1:i} < ${2:arr}.length; ${1:i}++) {\n  ${3}\n}", { label: "for", detail: "For loop", type: "keyword" }),
    snippetCompletion("try {\n  ${1}\n} catch (err) {\n  console.error(err);\n}", { label: "try", detail: "Try/Catch", type: "keyword" }),
    snippetCompletion('const res = await fetch("${1:url}");\nconst data = await res.json();', { label: "fetch", detail: "Fetch Async JSON", type: "function" }),
    snippetCompletion("const [${1:state}, set${2:State}] = useState(${3:null});", { label: "useState", detail: "React useState", type: "function" }),
    snippetCompletion("useEffect(() => {\n  ${1}\n}, [${2}]);", { label: "useEffect", detail: "React useEffect", type: "function" }),
    snippetCompletion("export default function ${1:Component}() {\n  return (\n    <div>\n      ${2}\n    </div>\n  );\n}", { label: "comp", detail: "React Component", type: "class" }),
  ],
  php: [
    snippetCompletion("<?php\n${1}\n?>", { label: "php", detail: "Tag PHP", type: "keyword" }),
    snippetCompletion('header("Content-Type: application/json; charset=utf-8");\necho json_encode([${1}]);', { label: "json", detail: "Response JSON PHP", type: "function" }),
    snippetCompletion('$pdo = new PDO("mysql:host=${1:localhost};dbname=${2:db};charset=utf8mb4", "${3:root}", "${4:}");\n$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);', { label: "pdo", detail: "Koneksi MySQL PDO", type: "class" }),
    snippetCompletion("foreach ($${1:items} as $${2:item}) {\n  ${3}\n}", { label: "foreach", detail: "Foreach Loop", type: "keyword" }),
    snippetCompletion("function ${1:nama}(${2}) {\n  ${3}\n}", { label: "fn", detail: "PHP Function", type: "keyword" }),
  ],
  py: [
    snippetCompletion("def ${1:nama}(${2}):\n    ${3:pass}", { label: "def", detail: "Python Function", type: "keyword" }),
    snippetCompletion("class ${1:Nama}:\n    def __init__(self${2}):\n        ${3:pass}", { label: "class", detail: "Python Class", type: "class" }),
    snippetCompletion('if __name__ == "__main__":\n    ${1:main()}', { label: "main", detail: "Entry point main", type: "keyword" }),
    snippetCompletion("try:\n    ${1}\nexcept Exception as e:\n    print(e)", { label: "try", detail: "Try/Except", type: "keyword" }),
    snippetCompletion("for ${1:item} in ${2:items}:\n    ${3:pass}", { label: "for", detail: "For loop", type: "keyword" }),
  ],
  rs: [
    snippetCompletion("fn ${1:nama}(${2}) -> ${3:()} {\n    ${4}\n}", { label: "fn", detail: "Rust Function", type: "keyword" }),
    snippetCompletion("#[tauri::command]\npub fn ${1:nama}(${2}) -> Result<${3:String}, String> {\n    ${4:Ok(String::new())}\n}", { label: "tauri", detail: "Tauri Command", type: "function" }),
    snippetCompletion("struct ${1:Nama} {\n    ${2}\n}", { label: "struct", detail: "Rust Struct", type: "class" }),
    snippetCompletion("match ${1:expr} {\n    ${2:_ => {}}\n}", { label: "match", detail: "Rust Match", type: "keyword" }),
  ],
  sql: [
    snippetCompletion("SELECT ${1:*}\nFROM ${2:tabel}\nWHERE ${3:1=1};", { label: "select", detail: "SELECT query", type: "keyword" }),
    snippetCompletion("INSERT INTO ${1:tabel} (${2:kolom}) VALUES (${3:nilai});", { label: "insert", detail: "INSERT query", type: "keyword" }),
    snippetCompletion("UPDATE ${1:tabel}\nSET ${2:kolom = nilai}\nWHERE ${3:id = 1};", { label: "update", detail: "UPDATE query", type: "keyword" }),
    snippetCompletion("CREATE TABLE ${1:tabel} (\n  id INT AUTO_INCREMENT PRIMARY KEY,\n  ${2:nama VARCHAR(100) NOT NULL}\n);", { label: "create", detail: "CREATE TABLE", type: "keyword" }),
  ],
  json: [
    snippetCompletion('{\n  "id": "${1:custom-agent}",\n  "name": "${2:Nama Agen}",\n  "baseUrl": "${3:https://api.groq.com/openai/v1}",\n  "model": "${4:llama-3.3-70b-versatile}",\n  "requiresApiKey": true,\n  "systemPrompt": "${5:Kamu adalah agen coding yang ringkas dan akurat.}"\n}', { label: "agent", detail: "Template Manifest Agen KODEXLR", type: "variable" }),
  ],
};

function getSnippetsForExt(ext = "") {
  if (["html", "htm", "xml", "svg", "vue", "svelte"].includes(ext)) return [...SNIPPETS.html, ...SNIPPETS.css, ...SNIPPETS.js];
  if (["css", "scss"].includes(ext)) return SNIPPETS.css;
  if (["js", "mjs", "cjs", "ts", "jsx", "tsx"].includes(ext)) return [...SNIPPETS.js, ...SNIPPETS.html];
  if (ext === "php") return [...SNIPPETS.php, ...SNIPPETS.html, ...SNIPPETS.sql];
  if (ext === "py") return SNIPPETS.py;
  if (ext === "rs") return SNIPPETS.rs;
  if (ext === "sql") return SNIPPETS.sql;
  if (ext === "json") return SNIPPETS.json;
  return [...SNIPPETS.html, ...SNIPPETS.js];
}

function makeSnippetSource(ext) {
  const list = getSnippetsForExt(ext);
  return (context) => {
    const word = context.matchBefore(/[!<\w-]+/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    return {
      from: word.from,
      options: list,
      validFor: /^[!<\w-]*$/,
    };
  };
}

// Auto-close HTML/XML tag on typing ">" (e.g. <html> -> <html>|</html>)
const VOID_TAGS = new Set(["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"]);
const autoCloseTagHandler = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== ">" || from !== to) return false;
  const line = view.state.doc.lineAt(from);
  const before = line.text.slice(0, from - line.from);
  const match = before.match(/<([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*)?$/);
  if (!match) return false;
  const tag = match[1];
  if (VOID_TAGS.has(tag.toLowerCase())) return false;
  const closing = `</${tag}>`;
  const after = view.state.doc.sliceString(from, from + closing.length);
  if (after === closing) return false;
  view.dispatch({
    changes: { from, to, insert: `>${closing}` },
    selection: { anchor: from + 1 },
    scrollIntoView: true,
  });
  return true;
});

async function loadLangExtension(path = "") {
  const ext = path.split(".").pop()?.toLowerCase() || "";
  switch (ext) {
    case "rs":
      return (await import("@codemirror/lang-rust")).rust();
    case "js":
    case "mjs":
    case "cjs":
    case "jsx":
      return (await import("@codemirror/lang-javascript")).javascript({ jsx: true });
    case "ts":
    case "tsx":
      return (await import("@codemirror/lang-javascript")).javascript({ typescript: true, jsx: true });
    case "html":
    case "htm":
    case "xml":
    case "svg":
    case "vue":
    case "svelte":
      return (await import("@codemirror/lang-html")).html({ autoCloseTags: true, matchClosingTags: true, selfClosingTags: true });
    case "css":
    case "scss":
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
    this.wrapped = true;
    this.view = new EditorView({
      state: EditorState.create({
        doc: "",
        extensions: [
          basicSetup,
          oneDark,
          langComp.of([]),
          wrapComp.of(EditorView.lineWrapping),
          compComp.of(autocompletion({ override: [makeSnippetSource("html")], activateOnTyping: true })),
          autoCloseTagHandler,
          keymap.of([
            { key: "Mod-/", run: toggleComment },
            { key: "Tab", run: indentMore },
            { key: "Shift-Tab", run: indentLess },
          ]),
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

  insertAtCursor(text) {
    const sel = this.view.state.selection.main;
    this.view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: text },
      selection: { anchor: sel.from + text.length },
      scrollIntoView: true,
    });
    this.view.focus();
  }

  toggleWrap() {
    this.wrapped = !this.wrapped;
    this.view.dispatch({
      effects: wrapComp.reconfigure(this.wrapped ? EditorView.lineWrapping : []),
    });
    return this.wrapped;
  }

  async setDocument(path, content) {
    const ext = path.split(".").pop()?.toLowerCase() || "";
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: content },
      selection: { anchor: 0 },
    });
    const langExt = await loadLangExtension(path);
    this.view.dispatch({
      effects: [
        langComp.reconfigure(langExt),
        compComp.reconfigure(autocompletion({ override: [makeSnippetSource(ext)], activateOnTyping: true })),
      ],
    });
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
