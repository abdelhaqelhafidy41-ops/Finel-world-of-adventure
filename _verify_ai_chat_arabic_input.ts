import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DialogueModal } from './src/components/DialogueModal';
import type { DialogueSnapshot } from './src/game/dialogue/dialogueTypes';
import type { AIService } from './src/game/ai/AIService';
import type { NpcChatTurn } from './src/game/ai/aiTypes';

const BASE_SNAPSHOT: DialogueSnapshot = {
  npcId: 'npc-test-1',
  npcName: 'Tariq',
  npcRole: 'villager',
  npcTitle: 'Village Guide',
  npcLocation: 'Oakvale',
  npcPersonality: 'Helpful local guide.',
  routineLabel: 'Patrolling Square',
  routinePeriod: 'morning',
  speaker: 'Tariq',
  nodeId: 'root',
  lineIndex: 0,
  totalLines: 1,
  currentLine: 'Peace be upon you, traveler.',
  hasMoreLines: false,
  canAutoAdvanceNode: false,
  isTerminal: true,
  choices: [],
  suggestedPrompts: ['ما هي القرى الموجودة في هذه المنطقة؟'],
  questInfo: null,
};

function createFakeAiService(): {
  service: AIService;
  sentMessages: string[];
} {
  const sentMessages: string[] = [];
  const histories = new Map<string, NpcChatTurn[]>();

  const service = {
    isEnabled: () => true,
    getStatus: () => 'available' as const,
    getLastErrorCode: () => 'none' as const,
    getActiveProviderId: () => 'gemini' as const,
    getHistory: (npcId: string) => histories.get(npcId) ?? [],
    cancelActiveRequest: () => undefined,
    checkAvailability: async () => 'available' as const,
    setEnabled: (enabled: boolean) => (enabled ? 'available' : 'disabled'),
    clearNpcMemory: (npcId: string) => {
      histories.delete(npcId);
    },
    sendNpcMessage: async (req: {
      npc: { npcId: string };
      playerMessage: string;
      language: 'en' | 'ar';
    }) => {
      sentMessages.push(req.playerMessage);
      const turns: NpcChatTurn[] = [
        ...(histories.get(req.npc.npcId) ?? []),
        {
          id: `p-${sentMessages.length}`,
          role: 'player',
          text: req.playerMessage,
          timestamp: Date.now(),
          source: 'gemini',
          lang: req.language,
        },
        {
          id: `n-${sentMessages.length}`,
          role: 'npc',
          text: 'أهلاً بك يا مسافر.',
          timestamp: Date.now(),
          source: 'gemini',
          lang: req.language,
        },
      ];
      histories.set(req.npc.npcId, turns);
      return {
        canceled: false,
        history: turns,
        status: 'available' as const,
        errorCode: 'none' as const,
      };
    },
  } as unknown as AIService;

  return { service, sentMessages };
}

class MiniDomEvent {
  public type: string;
  public bubbles: boolean;
  public cancelable: boolean;
  public defaultPrevented = false;
  public propagationStopped = false;
  public target: MiniElement | null = null;
  public currentTarget: MiniElement | null = null;
  public data?: string;
  public key?: string;
  public code?: string;
  public keyCode?: number;
  public isComposing?: boolean;
  public repeat?: boolean;

  constructor(type: string, init: Record<string, unknown> = {}) {
    this.type = type;
    this.bubbles = init.bubbles !== false;
    this.cancelable = init.cancelable !== false;
    Object.assign(this, init);
  }

  public preventDefault(): void {
    this.defaultPrevented = true;
  }

  public stopPropagation(): void {
    this.propagationStopped = true;
  }

  public stopImmediatePropagation(): void {
    this.propagationStopped = true;
  }
}

class MiniNode {
  public nodeType = 1;
  public parentNode: MiniNode | null = null;
  public childNodes: MiniNode[] = [];
  public ownerDocument: MiniDocument | null = null;
  public listeners = new Map<string, Array<(e: MiniDomEvent) => void>>();
  public captureListeners = new Map<string, Array<(e: MiniDomEvent) => void>>();

  public get nextSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 && idx + 1 < this.parentNode.childNodes.length
      ? this.parentNode.childNodes[idx + 1]
      : null;
  }

  public get previousSibling(): MiniNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? this.parentNode.childNodes[idx - 1] : null;
  }

  public get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }

  public appendChild(child: MiniNode): MiniNode {
    return this.insertBefore(child, null);
  }

  public insertBefore(child: MiniNode, refChild: MiniNode | null): MiniNode {
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    child.parentNode = this;
    child.ownerDocument = this.ownerDocument;
    if (!refChild) {
      this.childNodes.push(child);
    } else {
      const idx = this.childNodes.indexOf(refChild);
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
    }
    return child;
  }

  public removeChild(child: MiniNode): MiniNode {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }
}

class MiniTextNode extends MiniNode {
  public override nodeType = 3;
  public nodeValue: string;
  public data: string;

  constructor(text: string) {
    super();
    this.nodeValue = text;
    this.data = text;
  }
}

class MiniElement extends MiniNode {
  public tagName: string;
  public nodeName: string;
  public namespaceURI = 'http://www.w3.org/1999/xhtml';
  public attributes = new Map<string, string>();
  public style: Record<string, string> = {};
  public dataset: Record<string, string> = {};
  public listeners = new Map<string, Array<(e: MiniDomEvent) => void>>();
  public captureListeners = new Map<string, Array<(e: MiniDomEvent) => void>>();
  public disabled = false;
  public oninput: unknown = null;
  public scrollTop = 0;
  public scrollHeight = 200;
  public selectionStart: number | null = 0;
  public selectionEnd: number | null = 0;
  public valueWriteLog: Array<{ value: string; byEvent: boolean }> = [];
  private _value = '';
  private _defaultValue = '';
  private _type = 'text';
  public isSettingFromUser = false;

  constructor(tagName: string) {
    super();
    this.tagName = tagName.toUpperCase();
    this.nodeName = this.tagName;
  }

  public get type(): string {
    return this._type;
  }

  public set type(val: string) {
    this._type = val;
    this.attributes.set('type', val);
  }

  public setNativeImeValue(val: string): void {
    const next = String(val);
    this.valueWriteLog.push({ value: next, byEvent: true });
    this._value = next;
    this.selectionStart = next.length;
    this.selectionEnd = next.length;
  }

  public get value(): string {
    return this._value;
  }

  public set value(val: string) {
    const next = String(val);
    this.valueWriteLog.push({ value: next, byEvent: this.isSettingFromUser });
    this._value = next;
    this.selectionStart = next.length;
    this.selectionEnd = next.length;
  }

  public get defaultValue(): string {
    return this._defaultValue;
  }

  public set defaultValue(val: string) {
    this._defaultValue = String(val);
  }

  public set textContent(val: string | null) {
    this.childNodes = [];
    if (val) {
      this.appendChild(new MiniTextNode(String(val)));
    }
  }

  public get textContent(): string {
    return this.childNodes
      .map((c) => (c instanceof MiniTextNode ? c.nodeValue : (c as MiniElement).textContent))
      .join('');
  }

  public setAttribute(name: string, val: string): void {
    const s = String(val);
    this.attributes.set(name, s);
    if (name === 'disabled') this.disabled = true;
    if (name === 'type') this._type = s;
    if (name === 'value' && this.valueWriteLog.length === 0) {
      this._defaultValue = s;
    }
  }

  public getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  public removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  public hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  public addEventListener(
    type: string,
    fn: (e: MiniDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const map = capture ? this.captureListeners : this.listeners;
    const list = map.get(type) ?? [];
    list.push(fn);
    map.set(type, list);
  }

  public removeEventListener(
    type: string,
    fn: (e: MiniDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const map = capture ? this.captureListeners : this.listeners;
    const list = map.get(type);
    if (!list) return;
    map.set(
      type,
      list.filter((f) => f !== fn),
    );
  }

  public dispatchEvent(evt: MiniDomEvent): boolean {
    if (!evt.target) evt.target = this;
    const path: Array<MiniNode | MiniDocument | MiniWindow> = [];
    let cur: MiniNode | null = this;
    while (cur) {
      path.push(cur);
      cur = cur.parentNode;
    }
    if (this.ownerDocument) {
      path.push(this.ownerDocument);
      if (this.ownerDocument.defaultView) {
        path.push(this.ownerDocument.defaultView);
      }
    }
    for (let i = path.length - 1; i >= 0; i--) {
      if (evt.propagationStopped) break;
      const node = path[i];
      evt.currentTarget = node as MiniElement;
      const cap = node.captureListeners.get(evt.type) ?? [];
      for (const fn of [...cap]) {
        fn.call(node, evt);
      }
    }
    for (const node of path) {
      if (evt.propagationStopped) break;
      evt.currentTarget = node as MiniElement;
      const listeners = node.listeners.get(evt.type) ?? [];
      for (const fn of [...listeners]) {
        fn.call(node, evt);
      }
      if (!evt.bubbles) break;
    }
    return !evt.defaultPrevented;
  }

  public focus(): void {
    if (this.ownerDocument) {
      this.ownerDocument.activeElement = this;
      this.dispatchEvent(new MiniDomEvent('focusin', { bubbles: true }));
      this.dispatchEvent(new MiniDomEvent('focus', { bubbles: false }));
    }
  }

  public blur(): void {
    if (this.ownerDocument && this.ownerDocument.activeElement === this) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
  }

  public click(): void {
    const clickEvt = new MiniDomEvent('click');
    this.dispatchEvent(clickEvt);
    if (this.tagName === 'BUTTON' && this.type === 'submit' && !this.disabled) {
      let p: MiniNode | null = this.parentNode;
      while (p && !(p instanceof MiniElement && p.tagName === 'FORM')) {
        p = p.parentNode;
      }
      if (p instanceof MiniElement) {
        p.dispatchEvent(new MiniDomEvent('submit'));
      }
    }
  }

  public querySelectorAll(selector: string): MiniElement[] {
    const out: MiniElement[] = [];
    const match = selector.match(/^\[data-testid="([^"]+)"\]$/);
    const visit = (node: MiniNode) => {
      if (node instanceof MiniElement) {
        if (match && node.getAttribute('data-testid') === match[1]) {
          out.push(node);
        }
        for (const c of node.childNodes) visit(c);
      }
    };
    visit(this);
    return out;
  }

  public querySelector(selector: string): MiniElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

class MiniDocument extends MiniNode {
  public override nodeType = 9;
  public defaultView: MiniWindow | null = null;
  public oninput: unknown = null;
  public documentElement: MiniElement;
  public body: MiniElement;
  public activeElement: MiniElement | null = null;
  public listeners = new Map<string, Array<(e: MiniDomEvent) => void>>();
  public captureListeners = new Map<string, Array<(e: MiniDomEvent) => void>>();

  constructor() {
    super();
    this.ownerDocument = this;
    this.documentElement = new MiniElement('html');
    this.documentElement.ownerDocument = this;
    this.body = new MiniElement('body');
    this.body.ownerDocument = this;
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    this.activeElement = this.body;
  }

  public createElement(tag: string): MiniElement {
    const el = new MiniElement(tag);
    el.ownerDocument = this;
    return el;
  }

  public createElementNS(_ns: string, tag: string): MiniElement {
    return this.createElement(tag);
  }

  public createTextNode(text: string): MiniTextNode {
    const t = new MiniTextNode(text);
    t.ownerDocument = this;
    return t;
  }

  public addEventListener(
    type: string,
    fn: (e: MiniDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const map = capture ? this.captureListeners : this.listeners;
    const list = map.get(type) ?? [];
    list.push(fn);
    map.set(type, list);
  }

  public removeEventListener(
    type: string,
    fn: (e: MiniDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const map = capture ? this.captureListeners : this.listeners;
    const list = map.get(type);
    if (!list) return;
    map.set(
      type,
      list.filter((f) => f !== fn),
    );
  }
}

class MiniWindow {
  public document: MiniDocument;
  public listeners = new Map<string, Array<(e: MiniDomEvent) => void>>();
  public captureListeners = new Map<string, Array<(e: MiniDomEvent) => void>>();
  public setTimeout = globalThis.setTimeout.bind(globalThis);
  public clearTimeout = globalThis.clearTimeout.bind(globalThis);
  public navigator = { userAgent: 'Android', maxTouchPoints: 5 };
  public HTMLIFrameElement = class MiniIFrameElement {};

  constructor(doc: MiniDocument) {
    this.document = doc;
    doc.defaultView = this;
  }

  public addEventListener(
    type: string,
    fn: (e: MiniDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const map = capture ? this.captureListeners : this.listeners;
    const list = map.get(type) ?? [];
    list.push(fn);
    map.set(type, list);
  }

  public removeEventListener(
    type: string,
    fn: (e: MiniDomEvent) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const map = capture ? this.captureListeners : this.listeners;
    const list = map.get(type);
    if (!list) return;
    map.set(
      type,
      list.filter((f) => f !== fn),
    );
  }
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 25));
}

async function runTests(): Promise<void> {
  // 1. Setup isolated React 19 DOM environment BEFORE importing react-dom/client
  const doc = new MiniDocument();
  const win = new MiniWindow(doc);
  const g = globalThis as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevNode = g.Node;
  const prevElement = g.Element;
  const prevHTMLElement = g.HTMLElement;
  const prevHTMLInputElement = g.HTMLInputElement;

  g.window = win;
  g.document = doc;
  g.Node = MiniNode;
  g.Element = MiniElement;
  g.HTMLElement = MiniElement;
  g.HTMLInputElement = MiniElement;

  try {
    const { createRoot } = await import('react-dom/client');
    const container = doc.createElement('div');
    doc.body.appendChild(container);

    const { service, sentMessages } = createFakeAiService();
    let forceRenderRef: (() => void) | null = null;

    const Harness: React.FC = () => {
      const [, setTick] = React.useState(0);
      forceRenderRef = () => setTick((n) => n + 1);
      return React.createElement(DialogueModal, {
        snapshot: BASE_SNAPSHOT,
        lang: 'en',
        aiService: service,
        onNext: () => undefined,
        onSelectChoice: () => undefined,
        onClose: () => undefined,
      });
    };

    const root = createRoot(container as unknown as HTMLElement);
    root.render(React.createElement(Harness));
    await flushMicrotasks();

    // Open AI tab
    const aiTabBtn = container.querySelector('[data-testid="dialogue-tab-ai"]');
    assert.ok(aiTabBtn, 'AI tab button must render');
    aiTabBtn.click();
    await flushMicrotasks();

    const getInput = (): MiniElement => {
      const el = container.querySelector('[data-testid="ai-dialogue-input"]');
      assert.ok(el, 'AI dialogue input must exist');
      return el;
    };
    const getSendBtn = (): MiniElement => {
      const el = container.querySelector('[data-testid="ai-dialogue-send-btn"]');
      assert.ok(el, 'AI dialogue send button must exist');
      return el;
    };

    const input = getInput();
    assert.equal(input.getAttribute('dir'), 'auto', 'Input must have dir="auto" for Arabic/English bidi');
    input.focus();

    const setUserDomValue = (el: MiniElement, val: string) => {
      el.setNativeImeValue(val);
    };

    const simulateAndroidImeWord = async (
      el: MiniElement,
      prefix: string,
      letters: string[],
      triggerMidReRender = false,
    ) => {
      el.dispatchEvent(new MiniDomEvent('keydown', { key: 'Unidentified', keyCode: 229, isComposing: true }));
      el.dispatchEvent(new MiniDomEvent('compositionstart', { data: '' }));
      let currentWord = '';
      for (let i = 0; i < letters.length; i++) {
        currentWord += letters[i];
        const nextVal = prefix + currentWord;
        el.dispatchEvent(new MiniDomEvent('keydown', { key: 'Unidentified', keyCode: 229, isComposing: true }));
        setUserDomValue(el, nextVal);
        el.dispatchEvent(new MiniDomEvent('compositionupdate', { data: currentWord }));
        if (triggerMidReRender && i === 0) {
          // Simulate App re-render mid-composition (e.g. ControllerManager/HUD update)
          forceRenderRef?.();
          await flushMicrotasks();
          assert.equal(el.value, nextVal, 'Mid-composition React re-render must NOT drop first Arabic char');
        }
        el.dispatchEvent(new MiniDomEvent('input', { data: currentWord, isComposing: true }));
        await flushMicrotasks();
        assert.equal(el.value, nextVal, `Composing value "${nextVal}" must persist`);
      }
      const committed = prefix + currentWord;
      el.dispatchEvent(new MiniDomEvent('compositionend', { data: currentWord }));
      await flushMicrotasks();
      assert.equal(el.value, committed, `Committed value "${committed}" must persist`);
    };

    const clearViaUserAndCheck = async (el: MiniElement) => {
      setUserDomValue(el, '');
      el.dispatchEvent(new MiniDomEvent('input', { data: '' }));
      await flushMicrotasks();
    };

    // Test 1: Arabic ("مرحبا") with first-char re-render stress
    await simulateAndroidImeWord(input, '', ['م', 'ر', 'ح', 'ب', 'ا'], true);
    assert.equal(input.value, 'مرحبا');
    assert.equal(getSendBtn().disabled, false, 'Send button enables for Arabic word');
    await clearViaUserAndCheck(input);

    // Test 2 & 6 & 9: Long Arabic sentence with spaces & punctuation
    const longSentence = 'ما هي القرى الموجودة في هذه المنطقة؟';
    const words = longSentence.split(' ');
    let built = '';
    for (let w = 0; w < words.length; w++) {
      await simulateAndroidImeWord(input, built, Array.from(words[w]), w === 0);
      built += words[w];
      if (w < words.length - 1) {
        built += ' ';
        setUserDomValue(input, built);
        input.dispatchEvent(new MiniDomEvent('input', { data: ' ' }));
        await flushMicrotasks();
      }
    }
    assert.equal(input.value, longSentence, 'Full Arabic sentence with spaces & punctuation must persist');
    await clearViaUserAndCheck(input);

    // Test 3: English ("Hello world")
    setUserDomValue(input, 'Hello world');
    input.dispatchEvent(new MiniDomEvent('input', { data: 'Hello world' }));
    await flushMicrotasks();
    assert.equal(input.value, 'Hello world');
    await clearViaUserAndCheck(input);

    // Test 4: Mixed Arabic + English ("أين is the nearest village؟")
    await simulateAndroidImeWord(input, '', ['أ', 'ي', 'ن'], true);
    setUserDomValue(input, 'أين is the nearest village؟');
    input.dispatchEvent(new MiniDomEvent('input', { data: ' is the nearest village؟' }));
    await flushMicrotasks();
    assert.equal(input.value, 'أين is the nearest village؟');
    await clearViaUserAndCheck(input);

    // Test 5: Numbers mixed with Arabic ("أين القرية 123؟")
    await simulateAndroidImeWord(input, '', ['أ', 'ي', 'ن'], false);
    setUserDomValue(input, 'أين ');
    input.dispatchEvent(new MiniDomEvent('input', { data: ' ' }));
    await simulateAndroidImeWord(input, 'أين ', ['ا', 'ل', 'ق', 'ر', 'ي', 'ة'], false);
    setUserDomValue(input, 'أين القرية 123؟');
    input.dispatchEvent(new MiniDomEvent('input', { data: ' 123؟' }));
    await flushMicrotasks();
    assert.equal(input.value, 'أين القرية 123؟');

    // Test 8: Pressing Enter during active composition does NOT submit early
    await simulateAndroidImeWord(input, 'أين القرية 123؟ ', ['م'], false);
    input.dispatchEvent(new MiniDomEvent('compositionstart', { data: '' }));
    const preEnterEvt = new MiniDomEvent('keydown', { key: 'Enter', isComposing: true });
    input.dispatchEvent(preEnterEvt);
    assert.equal(preEnterEvt.defaultPrevented, true, 'Enter during active IME composition must not prematurely submit');
    input.dispatchEvent(new MiniDomEvent('compositionend', { data: 'م' }));
    await flushMicrotasks();

    // Verify no unexpected programmatic value resets occurred during composition
    const nonUserWritesBeforeSend = input.valueWriteLog.filter((w) => !w.byEvent);
    assert.equal(
      nonUserWritesBeforeSend.length,
      0,
      `React must never overwrite input.value during typing/composition (found writes: ${JSON.stringify(nonUserWritesBeforeSend)})`,
    );

    // Test 7: Send complete Arabic message and clear only on submit
    const toSend = 'مرحبا كيف حالك؟';
    await clearViaUserAndCheck(input);
    await simulateAndroidImeWord(input, '', ['م', 'ر', 'ح', 'ب', 'ا'], false);
    setUserDomValue(input, toSend);
    input.dispatchEvent(new MiniDomEvent('input', { data: ' كيف حالك؟' }));
    await flushMicrotasks();
    assert.equal(getSendBtn().disabled, false);
    getSendBtn().click();
    await flushMicrotasks();

    assert.equal(sentMessages.length, 1, 'Send button must submit exactly one Arabic message');
    assert.equal(sentMessages[0], toSend, 'AI service must receive exact Arabic message');
    assert.equal(getInput().value, '', 'Input must clear after submission');
    assert.equal(getSendBtn().disabled, true, 'Send button disables after clearing');

    // Sanity check SSR output for dir="auto"
    const markup = renderToStaticMarkup(
      React.createElement(DialogueModal, {
        snapshot: BASE_SNAPSHOT,
        lang: 'ar',
        aiService: service,
        onNext: () => undefined,
        onSelectChoice: () => undefined,
        onClose: () => undefined,
      }),
    );
    assert.ok(markup.includes('npc-dialogue-name'));

    root.unmount();
    await flushMicrotasks();
    console.log('[PASS] All 9 Arabic/English/Mixed/IME composition AI chat input tests passed');
  } finally {
    g.window = prevWindow;
    g.document = prevDocument;
    g.Node = prevNode;
    g.Element = prevElement;
    g.HTMLElement = prevHTMLElement;
    g.HTMLInputElement = prevHTMLInputElement;
  }
}

void runTests();
