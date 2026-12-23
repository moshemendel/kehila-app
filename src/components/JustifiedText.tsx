import React, { useState } from 'react';
import { Text, View, StyleSheet, StyleProp, TextStyle, ViewStyle, NativeSyntheticEvent, TextLayoutEventData } from 'react-native';
import { useReadingParagraph } from './ReadingView';

/**
 * A paragraph set like a printed siddur: every line justified to both edges,
 * and the last, shorter line centered. React Native has textAlign 'justify'
 * but no text-align-last, so the paragraph is laid out justified with its last
 * line drawn transparent (the line breaks stay exactly where they were), and
 * that line is drawn again, centered, over the place it took. A paragraph of
 * one line is simply centered.
 *
 * Children may be text and nested <Text> (a verse number, a small note); they
 * are flattened to styled runs so the last line can be cut out of them. Any
 * other child leaves the paragraph justified, with its last line where it falls.
 */

// Not 'transparent': on Android's new architecture a colour of 0 reads as
// "no colour" and the span takes its parent's. Transparent white is alpha 0
// but not the number 0. (Alpha 1/255 still left a faint ghost on Android.)
const HIDDEN: TextStyle = { color: 'rgba(255,255,255,0)' };

interface Run { text: string; style?: StyleProp<TextStyle> }

function flatten(node: React.ReactNode, style: StyleProp<TextStyle> | undefined, out: Run[]): boolean {
  if (node === null || node === undefined || typeof node === 'boolean') return true;
  if (typeof node === 'string' || typeof node === 'number') { out.push({ text: String(node), style }); return true; }
  if (Array.isArray(node)) return node.every((n) => flatten(n, style, out));
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode; style?: StyleProp<TextStyle> };
    if (node.type === React.Fragment) return flatten(props.children, style, out);
    if (node.type === Text) return flatten(props.children, style ? [style, props.style] : props.style, out);
  }
  return false;
}

/** The runs cut to the characters [from, to). */
function slice(runs: Run[], from: number, to: number, extra?: StyleProp<TextStyle>): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let at = 0;
  runs.forEach((r, i) => {
    const a = Math.max(from, at), b = Math.min(to, at + r.text.length);
    if (a < b) {
      const text = r.text.slice(a - at, b - at);
      out.push(r.style || extra ? <Text key={i} style={[r.style, extra]}>{text}</Text> : text);
    }
    at += r.text.length;
  });
  return out;
}

export default function JustifiedText({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const [layout, setLayout] = useState<{ lines: number; from: number; y: number } | null>(null);
  const place = useReadingParagraph();
  const runs: Run[] = [];
  const flat = flatten(children, undefined, runs);
  const length = runs.reduce((n, r) => n + r.text.length, 0);

  const onTextLayout = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    const lines = e.nativeEvent.lines;
    const from = lines.slice(0, -1).reduce((n, l) => n + l.text.length, 0);
    const y = lines.length ? lines[lines.length - 1].y : 0;
    const next = { lines: lines.length, from, y };
    setLayout((prev) => (prev && prev.lines === next.lines && prev.from === from && prev.y === y ? prev : next));
  };

  // Only when the measured lines add up to the text can its last line be cut out.
  const canCut = flat && !!layout && layout.lines > 1 && layout.from < length;
  if (!canCut) {
    const single = flat && layout?.lines === 1;
    return (
      <Text ref={place as React.RefObject<Text>} style={[style, { textAlign: single ? 'center' : 'justify' }]} onTextLayout={onTextLayout}>
        {children}
      </Text>
    );
  }

  // The centered copy leaves out the spaces at either end of the line.
  const whole = runs.map((r) => r.text).join('');
  let a = layout!.from, b = length;
  while (a < b && /\s/.test(whole[a])) a++;
  while (b > a && /\s/.test(whole[b - 1])) b--;

  // The copy sits where the line's text starts: below any top margin and
  // padding of the paragraph. The box keeps the paragraph's own place in a row.
  const flatStyle = StyleSheet.flatten(style) ?? {};
  const num = (...v: unknown[]) => (v.find((x) => typeof x === 'number') as number | undefined) ?? 0;
  const top = layout!.y
    + num(flatStyle.marginTop, flatStyle.marginVertical, flatStyle.margin)
    + num(flatStyle.paddingTop, flatStyle.paddingVertical, flatStyle.padding);
  const box: ViewStyle = {
    flex: flatStyle.flex, flexGrow: flatStyle.flexGrow, flexShrink: flatStyle.flexShrink,
    flexBasis: flatStyle.flexBasis, alignSelf: flatStyle.alignSelf, width: flatStyle.width,
  };

  return (
    <View ref={place as React.RefObject<View>} style={box}>
      <Text style={[style, { textAlign: 'justify' }, box.flex !== undefined && { flex: undefined }]} onTextLayout={onTextLayout}>
        {slice(runs, 0, layout!.from)}
        {slice(runs, layout!.from, length, HIDDEN)}
      </Text>
      <Text
        style={[style, {
          position: 'absolute', left: 0, right: 0, top, flex: undefined,
          marginTop: 0, marginBottom: 0, marginVertical: 0, paddingTop: 0, paddingBottom: 0, paddingVertical: 0,
          textAlign: 'center',
        }]}
        numberOfLines={1}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        {slice(runs, a, b)}
      </Text>
    </View>
  );
}
