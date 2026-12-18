import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');

test('manifest.json 结构合法且所有引用资源文件真实存在', () => {
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.side_panel?.default_path);
  assert.ok(fs.existsSync(path.join(ROOT, manifest.side_panel.default_path)));
  assert.ok(fs.existsSync(path.join(ROOT, manifest.background.service_worker)));

  for (const iconPath of Object.values(manifest.icons)) {
    const abs = path.join(ROOT, iconPath);
    assert.ok(fs.existsSync(abs), `缺少图标文件: ${iconPath}`);
    assert.ok(fs.statSync(abs).size > 200, `图标文件过小/损坏: ${iconPath}`);
  }

  for (const cs of manifest.content_scripts) {
    assert.equal(cs.all_frames, true, '必须开启 all_frames 以支持 Google Payments 内部 iframe');
    for (const jsFile of cs.js) {
      assert.ok(fs.existsSync(path.join(ROOT, jsFile)), `缺少内容脚本: ${jsFile}`);
    }
  }
});

test('所有 JS 源码通过 Node 语法检查（零语法错误）', () => {
  const jsFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) jsFiles.push(full);
    }
  }
  walk(path.join(ROOT, 'src'));
  assert.ok(jsFiles.length >= 10);

  for (const file of jsFiles) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  }
});
