import { NodeTypes, parse } from '@vue/compiler-dom';
import type { ElementNode, TemplateChildNode } from '@vue/compiler-dom';

export type Finding =
  | { kind: 'text'; text: string; start: number; end: number; line: number; column: number }
  | {
      kind: 'attribute';
      attribute: string;
      text: string;
      start: number;
      end: number;
      line: number;
      column: number;
    };

/** Static attributes whose value is shown to the user. */
const TRANSLATABLE_ATTRIBUTES = new Set(['placeholder', 'title', 'aria-label', 'alt']);

const HAS_LETTER = /\p{L}/u;

/**
 * Finds hardcoded user-facing strings inside the `<template>` block of a Vue SFC.
 * Offsets are into the whole `source`, sorted by `start`.
 */
export function scanTemplate(source: string): Finding[] {
  const root = parse(source, { parseMode: 'sfc' });
  const template = root.children.find(
    (node): node is ElementNode => node.type === NodeTypes.ELEMENT && node.tag === 'template',
  );
  if (!template) return [];

  const findings: Finding[] = [];
  walk(template.children, source, findings);
  return findings.sort((a, b) => a.start - b.start);
}

function walk(nodes: TemplateChildNode[], source: string, findings: Finding[]): void {
  for (const node of nodes) {
    if (node.type === NodeTypes.TEXT) {
      // `content` is entity-decoded and whitespace-condensed, so it is the text to match.
      // The offsets come from the raw source, so a later replace hits the right bytes.
      const text = node.content.trim();
      if (!HAS_LETTER.test(text)) continue;
      const raw = source.slice(node.loc.start.offset, node.loc.end.offset);
      const leading = raw.length - raw.trimStart().length;
      const trailing = raw.length - raw.trimEnd().length;
      const leadingPart = raw.slice(0, leading);
      const newlines = leadingPart.split('\n').length - 1;
      const column =
        newlines === 0 ? node.loc.start.column + leading : leading - leadingPart.lastIndexOf('\n');
      findings.push({
        kind: 'text',
        text,
        start: node.loc.start.offset + leading,
        end: node.loc.end.offset - trailing,
        line: node.loc.start.line + newlines,
        column,
      });
    } else if (node.type === NodeTypes.ELEMENT) {
      for (const prop of node.props) {
        // ATTRIBUTE is a static attribute only; `:x`, `v-bind:x`, `@x` are DIRECTIVE.
        if (prop.type !== NodeTypes.ATTRIBUTE) continue;
        if (!TRANSLATABLE_ATTRIBUTES.has(prop.name)) continue;
        const text = prop.value?.content.trim() ?? '';
        if (!HAS_LETTER.test(text)) continue;
        findings.push({
          kind: 'attribute',
          attribute: prop.name,
          text,
          start: prop.loc.start.offset,
          end: prop.loc.end.offset,
          line: prop.loc.start.line,
          column: prop.loc.start.column,
        });
      }
      walk(node.children, source, findings);
    }
    // COMMENT, INTERPOLATION and the rest are skipped.
  }
}
