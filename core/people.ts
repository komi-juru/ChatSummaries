/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

/**
 * Short tags ({u1}, {u2}…) for the people in a chat log. The model writes a tag wherever it means a person,
 * so its output never has to be searched for names: each tag maps back to exactly one user.
 */
export class PeopleTags {
    private readonly people = new Map<string, { tag: string; name: string; }>();
    private readonly ids = new Map<string, string>();

    /** "Name {uN}" for the chat log. */
    label(id: string, name: string): string {
        let person = this.people.get(id);
        if (!person) {
            person = { tag: `u${this.people.size + 1}`, name };
            this.people.set(id, person);
            this.ids.set(person.tag, id);
        }
        return `${name} {${person.tag}}`;
    }

    /** Tags in the model's output become `<@id>` mentions; unknown tags are dropped. */
    resolve(summary: string): string {
        // Tolerates the usual slips: "{U1}", "{ u1 }", "{{u1}}", "@{u1}".
        let text = summary.replace(/@?\{\{?\s*(u\d+)\s*\}?\}/gi, (_, tag: string) => {
            const id = this.ids.get(tag.toLowerCase());
            return id ? `<@${id}>` : "";
        });
        // The model sometimes writes the name next to the tag as well, often in bold: "Alice {u1}", "**Alice** {u1}",
        // "Alice ({u1})" or "{u1} (Alice)". The mention already shows the name, so the written one is dropped.
        for (const [id, { name }] of this.people) {
            const written = `(?:\\*\\*|__)?@?${escapeRegExp(name)}(?:\\*\\*|__)?`;
            const mention = `<@${id}>`;
            text = text
                .replace(new RegExp(`${written}[ \\t]*\\([ \\t]*${mention}[ \\t]*\\)|${written}[ \\t]*${mention}`, "gi"), mention)
                .replace(new RegExp(`${mention}[ \\t]*\\(${written}\\)`, "gi"), mention);
        }
        // And sometimes the tag twice in a row ("{u1} {u1}", "{u1}({u1})").
        text = text.replace(/(<@\d+>)(?:[ \t]*\(?[ \t]*\1[ \t]*\)?)+/g, "$1");
        return text.replace(/[ \t]{2,}/g, " ");
    }
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `<@id>` mentions as plain names, for places that cannot show mentions. */
export function mentionsToNames(text: string, nameOf: (id: string) => string): string {
    return text.replace(/<@!?(\d+)>/g, (_, id: string) => nameOf(id));
}
