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
        let text = summary.replace(/@?\{(u\d+)\}/g, (_, tag: string) => {
            const id = this.ids.get(tag);
            return id ? `<@${id}>` : "";
        });
        // The model sometimes writes the name next to the tag as well ("Alice {u1}" or "Alice ({u1})").
        for (const [id, { name }] of this.people) {
            text = text.replace(new RegExp(`@?${escapeRegExp(name)}\\s*\\(\\s*<@${id}>\\s*\\)|@?${escapeRegExp(name)}\\s+<@${id}>`, "g"), `<@${id}>`);
        }
        return text.replace(/[ \t]{2,}/g, " ");
    }
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `<@id>` mentions as plain names, for places that cannot show mentions. */
export function mentionsToNames(text: string, nameOf: (id: string) => string): string {
    return text.replace(/<@!?(\d+)>/g, (_, id: string) => nameOf(id));
}
