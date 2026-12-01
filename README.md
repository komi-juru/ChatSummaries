# ChatSummaries

AI chat summarization for vencord

<img width="654" height="772" alt="image" src="https://github.com/user-attachments/assets/b6719b69-e10c-4cf7-9d4d-f0a79304bf64" />

## Features

- **AI summaries** – Summarize the last 1–24 hours or the last 100–2000 messages with Gemini.
- **Two formats** – By time segment, or the whole conversation grouped by topic.
- **Export & webhook** – Save the log as `.txt` or post the summary to a Discord webhook.
- **Per-channel prompts** – Custom instructions for each channel.

---

## Install

Building Vencord from source is required.

### 1. Install prerequisites

Install [**Git**](https://git-scm.com/) and [**Node.js**](https://nodejs.org/), then install `pnpm`:

```bash
npm install -g pnpm
```

### 2. Clone Vencord

```bash
git clone https://github.com/Vendicated/Vencord
```

### 3. Install ChatSummaries
```bash
cd Vencord/src
mkdir userplugins
cd userplugins
git clone https://github.com/komi-juru/ChatSummaries.git ChatSummaries
pnpm build
pnpm inject
```

---

## Update

```bash
cd Vencord/src/userplugins/ChatSummaries
git pull
pnpm build
```

---

## API Keys

Configure your API key in the plugin settings.

- **Gemini** – https://aistudio.google.com/api-keys

---

## Privacy

This plugin does not collect personal data. However, messages are sent to your chosen AI API; please use caution in channels with sensitive information. If a webhook is set, the summary is also posted to that Discord webhook (only Discord webhook URLs are accepted).
> **Disclaimer:** This plugin is not officially supported by Vencord.
