// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// The style reset hides list markers, and WebKit, which runs the iOS app, then reports a
// marker-less <ul> or <ol> to VoiceOver as a plain group without its item count. An explicit
// role="list" keeps it announced as a list. jsdom applies no such rule, so rendered tests
// cannot notice a missing role; this scan of the source can.

const srcFolder = fileURLToPath(new URL(".", import.meta.url));

// Lists that still lack the role, counted per file. A count must match exactly, so a new
// list in one of these files, or a fixed one, fails until this table is updated.
const pending: Record<string, number> = {
  // Open branches fix/workout-library-integrity and fix/sync-cloud-reset change this file.
  // After both merge, add role="list" to its list and delete this entry.
  "components/AccountPanel.tsx": 1,
  // Open branches fix/endurance-session-expiry and chore/vega-ci-followups change this file.
  // After both merge, add role="list" to its two lists and delete this entry.
  "components/EnduranceScreen.tsx": 2,
};

interface ListElement { file: string; line: number; tag: string; role: boolean }

// Parsing as TSX, rather than matching text, follows tags across lines and past "=>" inside
// attributes, and skips "<ul" in comments and strings. A tag chosen through a variable
// (<Tag>) is not seen.
function findLists(file: string, text: string): ListElement[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lists: ListElement[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && /^(ul|ol)$/.test(node.tagName.getText(source))) {
      const role = node.attributes.properties.some(attribute => ts.isJsxAttribute(attribute)
        && attribute.name.getText(source) === "role" && attribute.initializer !== undefined
        && ts.isStringLiteral(attribute.initializer) && attribute.initializer.text === "list");
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      lists.push({ file, line, tag: node.tagName.getText(source), role });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return lists;
}

describe("list semantics", () => {
  it("finds multi-line, nested and self-closing lists and accepts only a literal list role", () => {
    const sample = [
      "// A <ul> named in a comment is not an element.",
      "const View = () => <div>",
      "  <ul role=\"list\"><li>One</li></ul>",
      "  <ol",
      "    className=\"space-y-1\"",
      "    onClick={() => count > 1}",
      "  ><li><ul><li>Nested</li></ul></li></ol>",
      "  <ul role=\"listbox\" />",
      "</div>;",
    ].join("\n");
    expect(findLists("sample.tsx", sample).map(list => `${list.line} ${list.tag} ${list.role}`))
      .toEqual(["3 ul true", "4 ol false", "7 ul false", "8 ul false"]);
  });

  it("gives every list the app renders an explicit list role", () => {
    const files = readdirSync(srcFolder, { recursive: true, encoding: "utf8" })
      .map(file => file.split("\\").join("/"))
      .filter(file => file.endsWith(".tsx") && !file.endsWith(".test.tsx"));
    const missing = files.flatMap(file => findLists(file, readFileSync(join(srcFolder, file), "utf8")))
      .filter(list => !list.role);
    expect(missing.filter(list => !(list.file in pending)).map(list => `${list.file}:${list.line} <${list.tag}>`)).toEqual([]);
    expect(Object.fromEntries(Object.keys(pending).map(file => [file, missing.filter(list => list.file === file).length])))
      .toEqual(pending);
  });
});
