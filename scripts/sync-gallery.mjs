#!/usr/bin/env node
// scripts/sync-gallery.mjs
// 画廊フォルダ (public/assets/images/gallery/<themeId>/) に新しく入れた PNG/JPG/WebP を自動で
// 末尾の連番 WebP に変換し、src/data/galleryThemes.ts の imageIds・coverImage を同期するスクリプト。
//
// 使い方:
//   npm run gallery:sync                # 既存番号を維持したまま新規画像のみ末尾連番で追加（いいね・コメント保護）
//   npm run gallery:sync -- --renumber  # 削除で空いた番号を 001 から詰め直して再番（※既存IDが変わるため注意）

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

const ROOT = process.cwd();
const GALLERY_DIR = path.join(ROOT, 'public/assets/images/gallery');
const THEMES_FILE = path.join(ROOT, 'src/data/galleryThemes.ts');
const shouldRenumber = process.argv.includes('--renumber');

function naturalPngRank(name) {
  const base = name.replace(/\.(png|jpe?g|webp)$/i, '');
  if (/-\d+$/.test(base)) return parseInt(base.match(/-(\d+)$/)[1], 10) + 1;
  if (/\(\d+\)$/.test(base)) return parseInt(base.match(/\((\d+)\)$/)[1], 10) + 1;
  return 1;
}

async function syncFolders() {
  const dirs = fs
    .readdirSync(GALLERY_DIR)
    .filter((d) => !d.startsWith('.') && fs.statSync(path.join(GALLERY_DIR, d)).isDirectory())
    .sort();

  const folderState = {};

  for (const dir of dirs) {
    const fullDir = path.join(GALLERY_DIR, dir);
    const allFiles = fs.readdirSync(fullDir).filter((f) => !f.startsWith('.'));

    // 既存の 001.webp 等を取得
    const numberedWebps = allFiles
      .filter((f) => /^\d+\.webp$/i.test(f))
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

    let maxNum = numberedWebps.reduce(
      (max, f) => Math.max(max, parseInt(f.replace(/\.webp$/i, ''), 10)),
      0
    );

    // 未変換の PNG / JPG / 非連番 WebP を末尾連番 WebP に変換
    const incomingFiles = allFiles
      .filter((f) => /\.(png|jpe?g|webp)$/i.test(f) && !/^\d+\.webp$/i.test(f))
      .sort((a, b) => naturalPngRank(a) - naturalPngRank(b) || a.localeCompare(b));

    for (const rawFile of incomingFiles) {
      maxNum += 1;
      const nextId = String(maxNum).padStart(3, '0');
      const srcPath = path.join(fullDir, rawFile);
      const destPath = path.join(fullDir, `${nextId}.webp`);

      await sharp(srcPath).webp({ quality: 84 }).toFile(destPath);
      const stat = fs.statSync(destPath);
      if (stat.size > 0) {
        fs.unlinkSync(srcPath);
        numberedWebps.push(`${nextId}.webp`);
        console.log(`[converted] ${dir}/${rawFile} -> ${dir}/${nextId}.webp (${Math.round(stat.size / 1024)} KB)`);
      }
    }

    const idMap = {};
    if (shouldRenumber && numberedWebps.length > 0) {
      numberedWebps.sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
      let changed = false;
      numberedWebps.forEach((file, idx) => {
        const oldId = file.replace(/\.webp$/i, '');
        const newId = String(idx + 1).padStart(3, '0');
        idMap[oldId] = newId;
        if (oldId !== newId) changed = true;
        fs.renameSync(path.join(fullDir, file), path.join(fullDir, `__tmp_${newId}.webp`));
      });
      Object.values(idMap).forEach((newId) => {
        fs.renameSync(path.join(fullDir, `__tmp_${newId}.webp`), path.join(fullDir, `${newId}.webp`));
      });
      if (changed) {
        console.log(`[renumbered] ${dir}: 001..${String(numberedWebps.length).padStart(3, '0')}`);
      }
    }

    const finalIds = fs
      .readdirSync(fullDir)
      .filter((f) => /^\d+\.webp$/i.test(f))
      .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
      .map((f) => f.replace(/\.webp$/i, ''));

    folderState[dir] = { ids: finalIds, idMap };
  }

  return folderState;
}

async function main() {
  const folderState = await syncFolders();

  // galleryThemes.ts を読み込んで各テーマの coverImage と imageIds を同期
  const src = fs.readFileSync(THEMES_FILE, 'utf8');
  const blockRegex = /\{\s*id:\s*"([^"]+)"[\s\S]*?imageIds:\s*\[[\s\S]*?\],?\s*\}/g;

  const updated = src.replace(blockRegex, (block, themeId) => {
    const state = folderState[themeId];
    if (!state) return block;

    const { ids, idMap } = state;
    const coverMatch = block.match(/coverImage:\s*"([^"]*)"/);
    let currentCover = coverMatch ? coverMatch[1] : '';

    if (idMap[currentCover]) {
      currentCover = idMap[currentCover];
    }
    if (!ids.includes(currentCover)) {
      currentCover = ids.length > 0 ? ids[ids.length - 1] : '';
    }

    const formattedIds =
      ids.length <= 9
        ? `[${ids.map((id) => `"${id}"`).join(', ')}]`
        : `[\n${ids.map((id) => `      "${id}",`).join('\n')}\n    ]`;

    let nextBlock = block.replace(/coverImage:\s*"[^"]*"/, `coverImage: "${currentCover}"`);
    nextBlock = nextBlock.replace(/imageIds:\s*\[[\s\S]*?\]/, `imageIds: ${formattedIds}`);
    return nextBlock;
  });

  if (updated !== src) {
    fs.writeFileSync(THEMES_FILE, updated, 'utf8');
    console.log('[synced] Updated src/data/galleryThemes.ts');
  } else {
    console.log('[synced] src/data/galleryThemes.ts is already up to date');
  }

  // 未登録フォルダ（画像が1枚以上あるのに GALLERY_THEMES にないフォルダ）を通知
  const registeredIds = new Set([...updated.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]));
  for (const [dir, state] of Object.entries(folderState)) {
    if (state.ids.length > 0 && !registeredIds.has(dir)) {
      console.warn(`[unregistered] Folder "${dir}" (${state.ids.length} images) is not yet listed in src/data/galleryThemes.ts`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
