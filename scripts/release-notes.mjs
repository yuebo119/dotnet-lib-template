#!/usr/bin/env node
// release-notes.mjs —— PROJECT_CONVENTIONS.md §三「发布」的机械载体
//
// 从 CHANGELOG.md 的版本段派生「精简 Release 正文」，禁止手写第二份变更内容。
// 派生规则与校验逻辑继承 PalORM `docs/发布变更日志规范.md` 与 `scripts/release-notes.cs`，
// 兼容两种版本标题：`## v1.3.0（2026-12-07）`（本规范）与 `## [6.8.0] - 2026-10-26`（PalORM 旧格式）。
//
// 用法:
//   node scripts/release-notes.mjs <version|unreleased> [选项]
// 选项:
//   --write <path>   写入文件（默认输出到 stdout）
//   --check          形态校验：头条存在且 ≤80 字、每条带短标题、body 体量 ≤ 上限
//   --max-chars <n>  body 字符上限（默认 1400，仅 --check 生效）
//   --tag <name>     覆盖对比链接的 tag 名（默认 v<version>）
// 退出码: 0 = 成功/校验通过；1 = FAIL；2 = 用法错
//
// 派生规则（单一事实源：CHANGELOG 版本段）:
//   头条        = 版本标题下第一段（≤80 字）
//   升级须知    = ### 💔 破坏性/行为变更 段，取「短标题：第一句」
//   本版变更    = 新功能 / 优化 / 问题修复 三节的短标题，跳过 〔内部〕 条目
//   页脚        = 完整变更日志链接 + compare 链接（仓库 URL 取自 git remote origin）

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MAX_HEADLINE = 80;
const DEFAULT_MAX_BODY = 1400;

// ── 参数 ──────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
if (argv.length < 1) {
    console.error('usage: release-notes.mjs <version|unreleased> [--write <path>] [--check] [--max-chars <n>] [--tag <name>]');
    process.exit(2);
}
const version = argv[0];
let writePath = '';
let checkMode = false;
let maxChars = DEFAULT_MAX_BODY;
let tagName = version === 'unreleased' ? '' : `v${version.replace(/^v/i, '')}`;

for (let i = 1; i < argv.length; i++) {
    switch (argv[i]) {
        case '--write': writePath = argv[++i]; break;
        case '--check': checkMode = true; break;
        case '--max-chars': maxChars = Number.parseInt(argv[++i], 10); break;
        case '--tag': tagName = argv[++i]; break;
        default:
            console.error(`未知参数 ${argv[i]}`);
            process.exit(2);
    }
}

const repoRoot = findRepoRoot();
const changelogPath = path.join(repoRoot, 'CHANGELOG.md');
if (!fs.existsSync(changelogPath)) {
    console.error('CHANGELOG.md 不存在');
    process.exit(1);
}

const lines = fs.readFileSync(changelogPath, 'utf8').split(/\r?\n/);

// ── 定位目标段 ────────────────────────────────────────────────────
// 标题形态：## vX.Y.Z（日期） / ## [X.Y.Z] - 日期 / ## [Unreleased]
const headingRe = /^##\s+(?:\[(?<bracket>[^\]]+)\]|v?(?<plain>\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?))(?<rest>.*)$/;
const headings = [];
for (let i = 0; i < lines.length; i++) {
    const m = headingRe.exec(lines[i]);
    if (m) headings.push({ index: i, version: (m.groups.bracket ?? m.groups.plain).trim() });
}
if (headings.length === 0) {
    console.error('CHANGELOG 中没有版本标题（## vX.Y.Z（日期） 或 ## [X.Y.Z] - 日期）');
    process.exit(1);
}
const targetIdx = headings.findIndex(h => normVersion(h.version) === normVersion(version));
if (targetIdx < 0) {
    console.error(`CHANGELOG 中未找到版本段 [${version}]`);
    process.exit(1);
}
const target = headings[targetIdx];
const sectionEnd = targetIdx + 1 < headings.length ? headings[targetIdx + 1].index : lines.length;
const section = lines.slice(target.index + 1, sectionEnd);
const prevVersion = targetIdx + 1 < headings.length ? headings[targetIdx + 1].version : '';

// ── 解析段内容 ────────────────────────────────────────────────────
let fail = 0;

const headline = extractHeadline(section);
if (headline.length === 0) {
    if (checkMode) {
        console.error('::error::版本段缺头条：标题下第一段必须是一句话概述（≤80 字，Release 页首行）');
        fail = 1;
    }
} else if ([...headline].length > MAX_HEADLINE && checkMode) {
    console.error(`::error::头条 ${[...headline].length} 字，超过 ${MAX_HEADLINE} 字上限：${headline}`);
    fail = 1;
}

const breaking = [];
const changes = [];
let currentGroup = '';
for (const line of section) {
    if (line.startsWith('### ')) { currentGroup = line; continue; }
    if (!line.startsWith('- ')) continue;
    const b = parseBullet(line);
    if (!b.hasTitle) {
        if (checkMode) {
            console.error(`::error::条目缺短标题（须写成 "- **标题**：细节"）：${truncate(line.trim(), 60)}`);
            fail = 1;
        }
    } else {
        if (checkMode) {
            const titleLen = [...b.title].length;
            if (titleLen < 2 || titleLen > 32) {
                console.error(`::error::短标题 ${titleLen} 字，须在 2 到 32 字之间：${b.title}`);
                fail = 1;
            }
            if (!b.hasColon) {
                console.error(`::error::短标题后缺全角冒号与细节：${truncate(line.trim(), 60)}`);
                fail = 1;
            } else if (b.detail.length === 0) {
                console.error(`::error::冒号后缺细节：${truncate(line.trim(), 60)}`);
                fail = 1;
            }
        }
    }
    if (currentGroup.includes('💔')) breaking.push(b);
    else changes.push(b);
}
if (breaking.length === 0 && changes.length === 0) {
    console.error('::error::版本段无任何条目');
    process.exit(1);
}

// ── 组装 body ─────────────────────────────────────────────────────
const out = [];
out.push(headline, '');

const breakingOut = breaking.filter(b => !b.internal);
if (breakingOut.length > 0) {
    out.push('## ⚠️ 升级须知', '');
    for (const b of breakingOut) {
        const first = firstSentence(b.detail);
        out.push(first.length > 0 ? `- **${b.title}**：${first}` : `- **${b.title}**`);
    }
    out.push('');
}

const changesOut = changes.filter(b => !b.internal);
if (changesOut.length > 0) {
    out.push('## 本版变更', '');
    for (const b of changesOut) out.push(`- **${b.title}**`);
    out.push('');
}

out.push('---', '');
const repoUrl = resolveRepoUrl();
const footer = [`[完整变更日志](${repoUrl}/blob/main/CHANGELOG.md)`];
if (prevVersion && tagName && prevVersion !== 'Unreleased') {
    footer.push(`[v${prevVersion.replace(/^v/, '')}...${tagName} 对比](${repoUrl}/compare/v${prevVersion.replace(/^v/, '')}...${tagName})`);
}
out.push(footer.join(' · '));

const body = out.join('\n') + '\n';

// ── 体量门禁 ──────────────────────────────────────────────────────
if (checkMode) {
    const len = [...body].length;
    console.log(`  头条: ${[...headline].length} 字`);
    console.log(`  升级须知: ${breakingOut.length} 条（源 ${breaking.length} 条，内部 ${breaking.length - breakingOut.length} 条）`);
    console.log(`  本版变更: ${changesOut.length} 条（源 ${changes.length} 条，内部 ${changes.length - changesOut.length} 条）`);
    console.log(`  body 体量: ${len} 字符（上限 ${maxChars}）`);
    if (len > maxChars) {
        console.error(`::error::Release body ${len} 字符超过 ${maxChars} 上限，请压缩条目细节或拆分为更小版本`);
        fail = 1;
    }
}
if (fail !== 0) {
    console.error(`\nFAIL Release notes 校验未通过（${version}）`);
    process.exit(1);
}

if (writePath) {
    fs.writeFileSync(writePath, body, 'utf8');
    if (!checkMode) console.log(`已写入 ${writePath}（${[...body].length} 字符）`);
} else {
    process.stdout.write(body);
}
if (checkMode) console.log(`\nPASS Release notes 校验通过（${version}，${[...body].length} 字符）`);

// ── 辅助 ──────────────────────────────────────────────────────────
function extractHeadline(sectionLines) {
    let buf = '';
    for (const raw of sectionLines) {
        const line = raw.trim();
        if (line.length === 0) {
            if (buf.length > 0) break;
            continue;
        }
        if (line.startsWith('#') || line.startsWith('- ')) break;
        buf += line.replace(/^>\s*/, '');
    }
    return buf;
}

function parseBullet(line) {
    const text = line.slice(2).trim();
    const internal = text.includes('〔内部〕');
    const m = /^- \*\*(?<title>[^*]{1,64})\*\*(?<rest>.*)$/.exec(line);
    if (m) {
        const title = m.groups.title.trim();
        const rest = m.groups.rest;
        const hasColon = /^[：:]/.test(rest.trimStart());
        const detail = rest.replace(/^[：:\s]+/, '').replace('〔内部〕', '').trim();
        return { title, detail, internal, hasTitle: true, hasColon };
    }
    const plain = text.replace('〔内部〕', '').trim();
    const cut = plain.search(/[：，。；]/);
    return {
        title: cut > 0 && cut <= 32 ? plain.slice(0, cut) : truncate(plain, 32),
        detail: plain,
        internal,
        hasTitle: false,
        hasColon: false,
    };
}

function firstSentence(detail) {
    if (!detail) return '';
    const end = detail.indexOf('。');
    const s = end >= 0 ? detail.slice(0, end + 1) : detail;
    return [...s].length > 160 ? `${s.slice(0, 160)}…` : s;
}

function truncate(s, max) {
    const chars = [...s];
    return chars.length <= max ? s : `${chars.slice(0, max).join('')}…`;
}

function normVersion(s) {
    return s.trim().replace(/^v/i, '').toLowerCase();
}

function resolveRepoUrl() {
    try {
        const remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], {
            cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        const m = /github\.com[:/](?<owner>[^/]+)\/(?<repo>[^/.]+)(?:\.git)?$/.exec(remote);
        if (m) return `https://github.com/${m.groups.owner}/${m.groups.repo}`;
    } catch { /* 无 git 或 remote 时回退环境变量 */ }
    if (process.env.GITHUB_REPOSITORY) return `https://github.com/${process.env.GITHUB_REPOSITORY}`;
    return '(缺少 git remote origin，无法生成链接)';
}

function findRepoRoot() {
    let dir = process.cwd();
    for (;;) {
        if (fs.existsSync(path.join(dir, 'CHANGELOG.md')) && fs.existsSync(path.join(dir, '.git'))) return dir;
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    // 没有 .git（如 CI 的浅检出仍有 .git；此处仅兜底）时以当前目录为根
    return process.cwd();
}
