/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

// Tests for the Discord-independent parts (collection rules, segments, prompts, webhook text).
// Run from the Vencord folder: node src/userplugins/ChatSummaries/tests/regression.cjs
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require(process.env.CHATSUMMARIES_TYPESCRIPT || "typescript");

const root = path.resolve(__dirname, "..");
const cache = new Map();

function load(relative) {
    const file = path.join(root, relative);
    if (cache.has(file)) return cache.get(file).exports;
    const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
    });
    const module = { exports: {} };
    cache.set(file, module);
    const localRequire = specifier => {
        if (!specifier.startsWith(".")) throw new Error(`Pure modules must not import ${specifier}`);
        return load(path.relative(root, path.resolve(path.dirname(file), specifier)) + ".ts");
    };
    new Function("require", "module", "exports", outputText)(localRequire, module, module.exports);
    return module.exports;
}

const { collectByScrolling, CollectError } = load("core/collect.ts");
const { selectMessages, latestMessages, describeForSummary, getMessageTime } = load("core/messages.ts");
const { splitIntoSegments, splitBySpan, buildChatLog, buildPrompt, languageName, parseTopic, formatWebhookDescription } = load("core/prompt.ts");

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 10, 30, 12);
const msg = (id, time, extra = {}) => ({ id, timestamp: time, content: `message ${id}`, author: { id: "1", username: "alice" }, ...extra });
const nameOf = author => author?.username ?? "?";

/** A fake Discord that loads `pageSize` older messages each time the chat is scrolled to the top. */
function fakeDiscord({ history, pageSize = 2, channel = "c1", scroller = true }) {
    let loaded = history.slice(-pageSize);
    let time = NOW;
    const env = {
        channel,
        scrolls: 0,
        getLoaded: () => ({ messages: loaded, hasMoreBefore: loaded.length < history.length }),
        getSelectedChannelId: () => env.channel,
        scrollToTop() {
            if (!scroller) return false;
            env.scrolls++;
            loaded = history.slice(-Math.min(history.length, loaded.length + pageSize));
            return true;
        },
        now: () => time,
        advance(ms) { time += ms; }
    };
    return env;
}

const fast = { intervalMs: 1 };

test("collection scrolls until the cutoff is loaded, then stops", async () => {
    const history = Array.from({ length: 10 }, (_, i) => msg(`m${i}`, NOW - (10 - i) * HOUR));
    const env = fakeDiscord({ history });
    const result = await collectByScrolling("c1", NOW - 5.5 * HOUR, env, fast);
    assert.equal(result.complete, true);
    assert.ok(result.messages.some(m => getMessageTime(m) < NOW - 5.5 * HOUR), "loads one page past the cutoff");
    assert.ok(env.scrolls < 5, "does not keep scrolling once the cutoff is reached");
});

test("collection does not scroll at all when enough history is already loaded", async () => {
    const history = [msg("old", NOW - 30 * HOUR), msg("new", NOW - HOUR)];
    const env = fakeDiscord({ history, pageSize: 2 });
    const result = await collectByScrolling("c1", NOW - 24 * HOUR, env, fast);
    assert.equal(env.scrolls, 0);
    assert.deepEqual(result.messages.map(m => m.id), ["old", "new"]);
});

test("collection stops at the top of the channel", async () => {
    const history = [msg("a", NOW - 3 * HOUR), msg("b", NOW - 2 * HOUR), msg("c", NOW - HOUR)];
    const result = await collectByScrolling("c1", NOW - 24 * HOUR, fakeDiscord({ history, pageSize: 1 }), fast);
    assert.equal(result.complete, true);
    assert.equal(result.messages.length, 3);
});

test("collection stops when nothing new loads, even without hasMoreBefore", async () => {
    const env = fakeDiscord({ history: [msg("a", NOW - HOUR)] });
    env.getLoaded = () => ({ messages: [msg("a", NOW - HOUR)] });
    const result = await collectByScrolling("c1", NOW - 24 * HOUR, env, { ...fast, idleTicks: 3 });
    assert.equal(result.complete, true);
    assert.equal(result.messages.length, 1);
});

test("switching channels stops collection instead of summarizing a partial log", async () => {
    const history = Array.from({ length: 20 }, (_, i) => msg(`m${i}`, NOW - (20 - i) * HOUR));
    const env = fakeDiscord({ history, pageSize: 1 });
    const scroll = env.scrollToTop;
    env.scrollToTop = () => { if (env.scrolls === 2) env.channel = "other"; return scroll(); };
    await assert.rejects(collectByScrolling("c1", NOW - 24 * HOUR, env, fast), error => error instanceof CollectError && error.reason === "channel_changed");
});

test("cancelling stops collection", async () => {
    const history = Array.from({ length: 50 }, (_, i) => msg(`m${i}`, NOW - (50 - i) * HOUR));
    const controller = new AbortController();
    const promise = collectByScrolling("c1", NOW - 48 * HOUR, fakeDiscord({ history, pageSize: 1 }), { intervalMs: 5, signal: controller.signal });
    setTimeout(() => controller.abort(), 12);
    await assert.rejects(promise, error => error.reason === "cancelled");
});

test("a missing chat scroller stops collection with an explanation", async () => {
    const history = Array.from({ length: 5 }, (_, i) => msg(`m${i}`, NOW - (5 - i) * HOUR));
    await assert.rejects(collectByScrolling("c1", NOW - 24 * HOUR, fakeDiscord({ history, scroller: false }), fast), error => error.reason === "no_scroller");
});

test("the time cap returns what was collected and marks it incomplete", async () => {
    const history = Array.from({ length: 100 }, (_, i) => msg(`m${i}`, NOW - (100 - i) * 60_000));
    const env = fakeDiscord({ history, pageSize: 1 });
    const scroll = env.scrollToTop;
    env.scrollToTop = () => { env.advance(60_000); return scroll(); };
    const result = await collectByScrolling("c1", NOW - 24 * HOUR, env, { ...fast, maxDurationMs: 5 * 60_000 });
    assert.equal(result.complete, false);
    assert.ok(result.messages.length > 0 && result.messages.length < 100);
});

test("progress reports the number of messages collected", async () => {
    const history = [msg("a", NOW - 3 * HOUR), msg("b", NOW - 2 * HOUR), msg("c", NOW - HOUR)];
    const counts = [];
    await collectByScrolling("c1", NOW - 24 * HOUR, fakeDiscord({ history, pageSize: 1 }), { ...fast, onProgress: count => counts.push(count) });
    assert.deepEqual(counts.slice(0, 3), [1, 2, 3]);
});

test("message selection applies the time range and user filter and sorts oldest first", () => {
    const messages = [
        msg("new", NOW - HOUR, { author: { id: "2", username: "bob" } }),
        msg("old", NOW - 30 * HOUR),
        msg("mid", NOW - 2 * HOUR)
    ];
    assert.deepEqual(selectMessages(messages, NOW - 24 * HOUR).map(m => m.id), ["mid", "new"]);
    assert.deepEqual(selectMessages(messages, NOW - 24 * HOUR, new Set(["2"])).map(m => m.id), ["new"]);
});

test("timestamps from Discord (moment-like), numbers and strings all resolve", () => {
    assert.equal(getMessageTime({ timestamp: { toDate: () => new Date(NOW) } }), NOW);
    assert.equal(getMessageTime({ timestamp: { valueOf: () => NOW } }), NOW);
    assert.equal(getMessageTime({ timestamp: new Date(NOW).toISOString() }), NOW);
    assert.equal(getMessageTime({}), 0);
});

test("filler is dropped, attachments and stickers are marked, and empty sticker lists are ignored", () => {
    assert.equal(describeForSummary(msg("a", NOW, { content: "ㅋㅋㅋㅋ" }), nameOf), null);
    assert.equal(describeForSummary(msg("a", NOW, { content: "look", attachments: [{}] }), nameOf), "alice: look [Attachment]");
    assert.equal(describeForSummary(msg("a", NOW, { content: "", stickerItems: [{}] }), nameOf), "alice: [Sticker]");
    assert.equal(describeForSummary(msg("a", NOW, { content: "hi", stickerItems: [], sticker_items: [] }), nameOf), "alice: hi");
});

test("24 hours become four 6-hour segments, oldest first, and a message sent right now is kept", () => {
    const segments = splitIntoSegments([msg("now", NOW), msg("early", NOW - 23 * HOUR), msg("too-old", NOW - 25 * HOUR)], 24, NOW);
    assert.equal(segments.length, 4);
    assert.ok(segments[0].start < segments[3].start);
    assert.deepEqual(segments[0].messages.map(m => m.id), ["early"]);
    assert.deepEqual(segments[3].messages.map(m => m.id), ["now"]);
    assert.equal(segments.flatMap(s => s.messages).length, 2);
});

test("the chat log lists only non-empty segments with their message counts", () => {
    const segments = splitIntoSegments([msg("a", NOW - HOUR), msg("b", NOW - 0.5 * HOUR, { content: "!!!" })], 3, NOW);
    const log = buildChatLog(segments, nameOf);
    assert.equal(log.messageCount, 2);
    assert.equal((log.text.match(/🕒/g) || []).length, 1);
    assert.match(log.text, /\(2 messages\)\nalice: message a$/);
});

test("prompts keep the format by default and put the one-time instruction first in priority", () => {
    const base = { language: "Korean", customPrompt: "", oneTimePrompt: "", keepFormat: true, chatLog: "\n\nLOG" };
    const plain = buildPrompt(base);
    assert.match(plain, /^You are a Korean summarization engine/);
    assert.match(plain, /\[Output Format and Rules\]/);
    assert.ok(plain.endsWith("Chat Log:\n\nLOG"));

    const custom = buildPrompt({ ...base, customPrompt: "Be funny", oneTimePrompt: "Only deadlines" });
    assert.match(custom, /^\[CRITICAL RULE\]/);
    assert.ok(custom.indexOf("[Base Custom Instruction: Be funny]") < custom.indexOf("[Urgent Additional Instruction (Highest Priority): Only deadlines]"));

    const free = buildPrompt({ ...base, oneTimePrompt: "List links only", keepFormat: false });
    assert.doesNotMatch(free, /\[Output Format and Rules\]/);
    assert.match(free, /\[Urgent Additional Instruction: List links only\]/);
});

test("Discord locales map to summary languages, defaulting to English", () => {
    assert.equal(languageName("ko"), "Korean");
    assert.equal(languageName("zh-TW"), "Chinese");
    assert.equal(languageName("pt-BR"), "English");
});

test("topic lines are recognized with or without brackets", () => {
    assert.equal(parseTopic("■ [Game Night]"), "Game Night");
    assert.equal(parseTopic("■ **Plans**"), "Plans");
    assert.equal(parseTopic("- bullet"), null);
});

test("webhook text highlights topics and never exceeds the embed limit or leaves a code block open", () => {
    const short = formatWebhookDescription("🕒 10:00–16:00 (3 messages)\nOne line\n■ [Plans]\n- Meet at 8", 3);
    assert.match(short, /^\*\*Summary \(3 messages\)\*\*/);
    assert.match(short, /```ansi\n\u001b\[2;34m■ \[Plans\]\u001b\[0m\n```/);

    const long = formatWebhookDescription(Array.from({ length: 400 }, (_, i) => i % 5 ? `- point ${i} with some extra words` : `■ [Topic ${i}]`).join("\n"), 999);
    assert.ok(long.length <= 4096, `length ${long.length}`);
    assert.equal((long.match(/```/g) || []).length % 2, 0);
    assert.ok(long.endsWith("…"));
});

test("message-count mode stops scrolling once enough messages are collected", async () => {
    const history = Array.from({ length: 40 }, (_, i) => msg(`m${i}`, NOW - (40 - i) * HOUR));
    const env = fakeDiscord({ history, pageSize: 5 });
    const result = await collectByScrolling("c1", 0, env, { ...fast, targetCount: 12 });
    assert.equal(result.complete, true);
    assert.ok(result.messages.length >= 12 && result.messages.length < 40);
    assert.equal(env.scrolls, 2);
    assert.deepEqual(latestMessages(selectMessages(result.messages, 0), 12).map(m => m.id), history.slice(-12).map(m => m.id));
});

test("message-count mode with fewer messages than asked ends at the top of the channel", async () => {
    const history = [msg("a", NOW - 2 * HOUR), msg("b", NOW - HOUR)];
    const result = await collectByScrolling("c1", 0, fakeDiscord({ history, pageSize: 1 }), { ...fast, targetCount: 500 });
    assert.equal(result.complete, true);
    assert.equal(result.messages.length, 2);
});

test("span segments cover the oldest to the newest message, at most four, with dates across days", () => {
    const short = splitBySpan([msg("a", NOW - HOUR), msg("b", NOW)]);
    assert.equal(short.length, 1);
    assert.equal(short[0].messages.length, 2);

    const long = splitBySpan(Array.from({ length: 30 }, (_, i) => msg(`m${i}`, NOW - i * 2 * HOUR)));
    assert.equal(long.length, 4);
    assert.equal(long.flatMap(s => s.messages).length, 30);
    assert.match(long[0].label, /^🕒 \d+\/\d+ \d{2}:\d{2}–\d+\/\d+ \d{2}:\d{2}$/);

    assert.deepEqual(splitBySpan([]), []);
    assert.equal(splitBySpan([msg("only", NOW)])[0].messages.length, 1);
});
