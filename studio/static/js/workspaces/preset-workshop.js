/* ============================================================================
 * Tela Studio Standalone Full-Screen Preset Workshop + Unified Beginner Preset Desk
 * 3 Ways to Build Presets (Workshop / Pro Capture / Universal ComfyUI+Preset Import)
 * -> Ultra-Clean 3-Step Beginner Creation Desk + Eiga Handoff
 * ========================================================================== */

import { state, store, VIDEO_SIZES, IMAGE_SIZES, PIKA_6STEP_KNOTS } from '../core/store-schema.js';
import { esc, numOr, toast, registerActions, invokeAction, syncLayoutStickyOffsets } from '../core/binding-actions.js';
import { callApiJson } from '../core/api-stream.js';
import { openModelsHighlight } from '../modals/system-modals.js';
import { setMode, setTask, syncLatentUpscale, syncChainedUpscale, syncControlField, renderExtraLoras, refreshCompatibilitySelects, syncSparkReblockReuse } from '../components/shared-panels.js';
import { setImgSubmode, syncImgField } from './image-upscale.js';
import { setSwapEngine, setVidSubmode, syncSwapField, syncVidField, onVidDurPreset, drawSig, syncBeginnerRecipeSelect, updateBeginnerSyncBanner } from './video-swap.js';
import { applyRecipe, renderRecipePills, schedulePreview } from './preflight-queue.js';

const _PW_DEFAULT_RECIPE_KEY = 'tela.ui.default_workshop_recipe';
const _PW_CZX15_KNOTS = '1,0.99,0.975,0.95,0.915,0.87,0.81,0.735,0.645,0.545,0.435,0.325,0.22,0.13,0.055,0';

function _pwMakeSlots(ov = {}) {
  return {
    base: { target_task: 'video', submode: 'standard', prefer_role: 'auto_submode', checkpoint: 'auto', dit_quant: 'auto', aspect: '16:9', mp: '0.98', seconds: 5, ...(ov.base || {}) },
    sampling: { preset: 'pika6', sampler: 'lcm', steps: 0, cfg: 1.0, shift: '', knots: PIKA_6STEP_KNOTS, dwd_adapter: '', spark_mode: 'on', spark_tau: null, spark_warmup: null, spark_min_rows: null, step_cache: 'off', spectral: 'off', window_mode: 'auto', ...(ov.sampling || {}) },
    loras: { primary: 'auto_pika', primary_strength: 1.0, secondary: '', secondary_strength: 0.8, extra: [], ...(ov.loras || {}) },
    upscale: { latent: 'off', latent_mode: 'split', latent_scale: 2.0, latent_denoise: 0.45, pixel: 'off', pixel_scale: 2.0, pixel_detail: 1.0, pixel_color_fix: 'lab', pixel_tile: 0, ...(ov.upscale || {}) },
    hardware: { vram_policy: 'auto', refiner_residency: 'auto', video_codec: 'auto', audio_mode: 'generate', metadata_mode: 'embed', preload_codecs: 'auto', ...(ov.hardware || {}) },
    bonus: { controlnet: 'off', refmod: false, inpaint: false, extend: false, ...(ov.bonus || {}) },
  };
}

const _PW_SLOTS_META = [
  { key: 'base',     num: '①', title: '模式与底模',     required: true,  accent: '#3B82F6' },
  { key: 'sampling', num: '②', title: '采样流派',       required: true,  accent: '#06B6D4' },
  { key: 'loras',    num: '③', title: '风格与增强 LoRA', required: false, accent: '#8B5CF6' },
  { key: 'upscale',  num: '④', title: '画质放大',       required: false, accent: '#10B981' },
  { key: 'hardware', num: '⑤', title: '防爆与压片',     required: true,  accent: '#F59E0B' },
];

const _PW_SCENE_CARDS = [
  {
    id: 'scene_fast4', recipeId: 'builtin_anyflow2', targetTask: 'video', icon: '⚡', title: '4步闪电试拍',
    desc: 'AnyFlow 2.0 极速 4 步流，几秒钟先看构图、景别和动作走向，废片不心疼。',
    chips: ['4步极速', '0.5MP 试拍', '8G+ 可跑'], recommendedVram: 8, tiers: ['mid_16g', 'low_8_12g'],
    slots: _pwMakeSlots({ base: { mp: '0.5' }, sampling: { preset: 'anyflow4', sampler: 'euler', steps: 4, shift: '12/3', knots: '' }, loras: { primary: 'auto_anyflow2' } }),
  },
  {
    id: 'scene_pika6', recipeId: 'builtin_pika6', targetTask: 'video', icon: '★', title: '6步高清主力',
    desc: 'Pika Flex 6 步蒸馏均衡流，速度与清晰度平衡最好，日常出片最省心。',
    chips: ['6步 LCM', '0.98MP 高清', '12G+ 甜点'], recommendedVram: 12, tiers: ['mid_16g', 'high_24g', 'unknown'],
    slots: _pwMakeSlots(),
  },
  {
    id: 'scene_czx15', recipeId: 'builtin_czx15', targetTask: 'video', icon: '🎬', title: '高清电影模式 · CZX 15步',
    desc: 'Tela 招牌免 LoRA 15 步渐进曲线 + Spark 精控，只需写画面描述，光影与胶片质感拉满。',
    chips: ['15步渐进', '免LoRA原生', '招牌电影感'], recommendedVram: 24, tiers: ['blackwell_32g', 'high_24g'],
    slots: _pwMakeSlots({ base: { submode: 'standard', prefer_role: 'fl2va', mp: '0.5', seconds: 15 }, sampling: { preset: 'czx15', sampler: 'euler', steps: 15, knots: _PW_CZX15_KNOTS, spark_tau: 1.3, spark_warmup: 0.2, spark_min_rows: 12288 }, loras: { primary: 'none' } }),
  },
  {
    id: 'scene_hd8', recipeId: 'builtin_lightx2v8', targetTask: 'video', icon: '🎥', title: '电影首尾帧 · 8步高动态',
    desc: 'LightX2V 8 步官方主力流，传首尾帧控制起止画面，大幅度动作与运镜过渡更稳不崩形。',
    chips: ['8步 Euler', 'Shift 6/3', '大运动稳态'], recommendedVram: 16, tiers: ['blackwell_32g', 'mid_16g'],
    slots: _pwMakeSlots({ base: { submode: 'fl2va', prefer_role: 'fl2va' }, sampling: { preset: 'lightx2v8', sampler: 'euler', steps: 8, shift: '6/3', knots: '' }, loras: { primary: 'auto_lightx2v' } }),
  },
  {
    id: 'scene_lockface', recipeId: '', targetTask: 'video', icon: '👤', title: '多图人物锁脸流',
    desc: '自动挂 Ref2VA 多参底座，适合短剧多角色同框、服装与长相一致性锁脸。',
    chips: ['Ref2VA 锁脸', '多图参考', '短剧一致性'], recommendedVram: 16, tiers: [],
    slots: _pwMakeSlots({ base: { submode: 'multiref', prefer_role: 'ref2va' }, sampling: { preset: 'anyflow4', sampler: 'euler', steps: 6, shift: '12/3', knots: '' }, loras: { primary: 'auto_anyflow2' }, bonus: { refmod: true } }),
  },
  {
    id: 'scene_lowvram', recipeId: '', targetTask: 'video', icon: '🛡️', title: '8G–12G 小显存稳跑流',
    desc: '专为非 5090 显卡打造：低显存流式防爆 + Host 卸载 + 超分分块 + Sidecar 长词保护。',
    chips: ['8G–12G 防爆', 'Host 驻留', '分块 512'], recommendedVram: 8, tiers: ['low_8_12g', 'unknown'],
    slots: _pwMakeSlots({ base: { mp: '0.5' }, upscale: { latent_scale: 1.5, pixel_tile: 512 }, hardware: { vram_policy: 'low_vram', refiner_residency: 'host', metadata_mode: 'sidecar', preload_codecs: 'off' } }),
  },
];

const _PW_EXTRA_TASK_CARDS = {
  swap: [
    { id: 'scene_swap_ref2va', targetTask: 'swap', icon: '👤', title: 'Ref2VA 高清锁脸换人', desc: '人物五官还原度高，适合特写与高清短视频换脸换人。', chips: ['Ref2VA', '0.98MP 高清'], tiers: ['blackwell_32g', 'high_24g', 'mid_16g'], slots: _pwMakeSlots({ base: { target_task: 'swap', submode: 'ref2va', prefer_role: 'ref2va', aspect: 'auto', mp: '0.98' } }) },
    { id: 'scene_swap_viggle', targetTask: 'swap', icon: '⚡', title: 'Viggle 6步动作换人', desc: '原生 6 步角色替换引擎，大幅度舞蹈与跑跳动作贴合极佳。', chips: ['Viggle 6步', '动作极稳'], tiers: ['blackwell_32g', 'mid_16g', 'unknown'], slots: _pwMakeSlots({ base: { target_task: 'swap', submode: 'viggle_swap', prefer_role: 'viggle_swap', aspect: 'auto', mp: '0.57' }, loras: { primary: 'none' } }) },
    { id: 'scene_swap_low', targetTask: 'swap', icon: '🛡️', title: '8G–12G 小显存稳跑换人', desc: '自动降压流式防爆 + Sidecar，小显存笔记本也能稳跑换人。', chips: ['8G–12G 防爆', 'Host 卸载'], tiers: ['low_8_12g', 'unknown'], slots: _pwMakeSlots({ base: { target_task: 'swap', submode: 'ref2va', prefer_role: 'ref2va', aspect: 'auto', mp: '0.5' }, hardware: { vram_policy: 'low_vram', refiner_residency: 'host', metadata_mode: 'sidecar' } }) },
  ],
  image: [
    { id: 'scene_img_2k', targetTask: 'image', icon: '🖼️', title: 'H3-Image 2K 商业精图', desc: '原生 6 步出 4MP 精图，兼顾皮肤细节、构图光影与中文排版。', chips: ['6步 PDD', '4MP 2K精图'], tiers: ['blackwell_32g', 'high_24g', 'mid_16g', 'unknown'], slots: _pwMakeSlots({ base: { target_task: 'image', submode: 'standard', prefer_role: 'image', aspect: '9:16', mp: '4mp' }, sampling: { preset: 'image_native', sampler: 'auto', steps: 6, knots: '' }, loras: { primary: 'none' }, hardware: { audio_mode: 'none' } }) },
    { id: 'scene_img_4k', targetTask: 'image', icon: '✨', title: 'H3-Image 4K 超分海报', desc: '4MP 原生出图后自动接 RelayVSR ×2 极速超分，直出超清海报。', chips: ['4MP ➔ 8K超分', 'RelayVSR ×2'], tiers: ['blackwell_32g', 'high_24g'], slots: _pwMakeSlots({ base: { target_task: 'image', submode: 'standard', prefer_role: 'image', aspect: '9:16', mp: '4mp' }, sampling: { preset: 'image_native', sampler: 'auto', steps: 6, knots: '' }, loras: { primary: 'none' }, upscale: { pixel: 'relayvsr', pixel_scale: 2.0 }, hardware: { audio_mode: 'none' } }) },
    { id: 'scene_img_low', targetTask: 'image', icon: '🛡️', title: '8G–12G 轻量极速生图', desc: '2MP 轻量高清 + 低显存防爆保护，几秒一张不爆显存。', chips: ['2MP 轻量', '8G–12G 防爆'], tiers: ['low_8_12g', 'unknown'], slots: _pwMakeSlots({ base: { target_task: 'image', submode: 'standard', prefer_role: 'image', aspect: '9:16', mp: '2mp' }, sampling: { preset: 'image_native', sampler: 'auto', steps: 6, knots: '' }, loras: { primary: 'none' }, hardware: { vram_policy: 'low_vram', refiner_residency: 'host', audio_mode: 'none', metadata_mode: 'sidecar' } }) },
  ],
};

const _PW_SAMPLING_PRESETS = [
  { id: 'anyflow4',  name: 'AnyFlow2 4步闪电',  sub: '4步 Euler · Shift 12/3 · 极速看构图', steps: 4,  sampler: 'euler',  cfg: 1.0, shift: '12/3', knots: '',               dwd: '',          lora: 'auto_anyflow2', step_cache: 'off', spark_mode: 'on', spark_tau: null, spark_warmup: null, spark_min_rows: null, window_mode: 'auto', badge: '4步' },
  { id: 'pika6',     name: 'Pika Flex 6步主力', sub: '6步 LCM 曲线 · 日常均衡省心',        steps: 0,  sampler: 'lcm',    cfg: 1.0, shift: '',     knots: PIKA_6STEP_KNOTS, dwd: '',          lora: 'auto_pika',     step_cache: 'off', spark_mode: 'on', spark_tau: null, spark_warmup: null, spark_min_rows: null, window_mode: 'auto', badge: '6步' },
  { id: 'lightx2v8', name: 'LightX2V 8步高动态', sub: '8步 Euler · Shift 6/3 · 动作更稳',  steps: 8,  sampler: 'euler',  cfg: 1.0, shift: '6/3',  knots: '',               dwd: '',          lora: 'auto_lightx2v', step_cache: 'off', spark_mode: 'on', spark_tau: null, spark_warmup: null, spark_min_rows: null, window_mode: 'auto', badge: '8步' },
  { id: 'czx15',     name: 'CZX 15步电影渐进流', sub: '15步渐进 Sigma + Spark 1.3 · 招牌画质', steps: 15, sampler: 'euler', cfg: 1.0, shift: '',    knots: _PW_CZX15_KNOTS,  dwd: '',          lora: 'none',          step_cache: 'off', spark_mode: 'on', spark_tau: 1.3,  spark_warmup: 0.2,  spark_min_rows: 12288, window_mode: 'auto', badge: '口碑' },
  { id: 'native25',  name: '原生 25步 + TeaCache', sub: '免LoRA 原生精绘 · 支持开 CFG',     steps: 25, sampler: 'euler',  cfg: 1.0, shift: '',     knots: '',               dwd: '',          lora: 'none',          step_cache: 'tea', spark_mode: 'on', spark_tau: null, spark_warmup: null, spark_min_rows: null, window_mode: 'auto', badge: '25步' },
  { id: 'pih3_dwd',  name: 'pi-H3 4步 DWD 秒出', sub: '绕过 3D VAE · 自动锁 INT8 单窗',    steps: 4,  sampler: 'piflow', cfg: 1.0, shift: '',     knots: '',               dwd: 'auto_pih3', lora: 'none',          step_cache: 'off', spark_mode: 'on', spark_tau: null, spark_warmup: null, spark_min_rows: null, window_mode: 'off',  badge: 'DWD' },
];

const _pwState = {
  open: false, returnMode: 'beginner', selectedSlot: 'base', bonusOpen: false,
  activeSceneId: 'scene_pika6', activeSavedId: '', guardNotices: [], snapSlot: '',
  previewPlan: null, previewLoading: false, previewTimer: null, previewSeq: 0, previewAbort: null,
  saveEditId: '', pendingOrigin: 'workshop',
  begStep: { video: 'choose', swap: 'choose', image: 'choose' },
  begOptMediaOpen: { video: false, swap: false, image: false },
  importDraft: null, importTargetTask: 'video',
  slots: _pwMakeSlots(),
};

function _pwClone(obj) { return JSON.parse(JSON.stringify(obj || {})); }
function _pwGetI18n() { return typeof I18n !== 'undefined' ? I18n : globalThis.I18n; }
function _pwGetStorage(k) { try { return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null; } catch { return null; } }
function _pwSetStorage(k, v) { try { if (typeof localStorage !== 'undefined') { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } } catch {} }
function _pwGetStatus() { return store.appStatus || globalThis.appStatus || null; }
function _pwGetRecipes() { return store.recipes || globalThis.recipes || []; }
function _pwOpts(pairs, cur) { return pairs.map(([v, l]) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join(''); }
function _pwField(lbl, inner) { return `<div class="pw-knob-field"><label>${lbl}</label>${inner}</div>`; }

function _pwDetectGpuTier() {
  const st = _pwGetStatus();
  const doc = st?.env?.doctor || {};
  const gpus = Array.isArray(st?.gpus) ? st.gpus : [];
  const cfg = st?.config || {};
  const gpuName = String(doc.gpu_name || gpus[0]?.name || '').trim();
  const vram = Number(doc.vram_total_gb || gpus[0]?.vram_total_gb || 0);
  const cc = Number(doc.gpu_cc || gpus[0]?.cc || 0);
  if (vram >= 22 && cc >= 120) return { tier: 'blackwell_32g', badge: `${gpuName || 'RTX 50系'} ${Math.round(vram)}GB · Blackwell 满血档`, shortHint: 'NVFP4 + 15步电影流与二采超分均可畅跑', vram, cc };
  if (vram >= 20) return { tier: 'high_24g', badge: `${gpuName || '旗舰卡'} ${Math.round(vram)}GB · 高画质主力档`, shortHint: '推荐 15步电影流或 6步/8步高清主力', vram, cc };
  if (vram > 13.5) return { tier: 'mid_16g', badge: `${gpuName || '主流独显'} ${Math.round(vram)}GB · 甜点均衡档`, shortHint: '推荐 6步高清主力或 4步闪电试拍', vram, cc };
  if (vram > 0 || cfg.vram_policy === 'low_vram') return { tier: 'low_8_12g', badge: `${gpuName || '小显存显卡'} ${vram > 0 ? Math.round(vram) + 'GB' : '8-12G'} · 防爆稳跑档`, shortHint: '已自动优先推荐小显存稳跑与 4步试拍方案', vram: vram || 8, cc };
  return { tier: 'unknown', badge: '本机硬件体检就绪 · 均衡推荐模式', shortHint: '支持 8G–32G 全系列显卡自动匹配安全参数', vram: 12, cc: 0 };
}

function _pwCatalogInstalled(id) {
  const item = (_pwGetStatus()?.models?.catalog || []).find(x => x.id === id);
  return item ? !!item.installed : null;
}

function _pwCheckSlotMissing(slotKey, customSlots = null) {
  const m = _pwGetStatus()?.models;
  if (!m) return null;
  const s = customSlots || _pwState.slots;
  const t = s.base.target_task || 'video';
  if (slotKey === 'base') {
    const dits = m.available_dit || [];
    if (t === 'image' && !dits.length) return { pkgId: 'dit_image_int4', label: '未检测到生图底模 · 点此去模型管家补齐' };
    if (t === 'swap' && (s.base.submode === 'viggle_swap' || s.base.submode === 'viggle_edit')) {
      const role = s.base.submode === 'viggle_edit' ? 'remake_edit' : 'remake_swap';
      if (!dits.some(d => d.role === role)) return { pkgId: role === 'remake_edit' ? 'dit_viggle_remake_edit_int4' : 'dit_viggle_remake_swap_int4', label: '未下载 Viggle 底模 · 点此去模型管家补齐' };
    } else if (t !== 'image' && !dits.some(d => d.role !== 'image')) return { pkgId: 'dit_fl2va_int4', label: '未检测到视频主底座 · 点此去模型管家补齐' };
  }
  if (slotKey === 'sampling' && s.sampling.dwd_adapter === 'auto_pih3' && !(m.available_dwd_adapters || []).length) {
    return { pkgId: 'adapter_pih3_4step_dwd', label: '缺少 pi-H3 DWD 权重 · 点此去模型管家补齐' };
  }
  if (slotKey === 'loras') {
    const loras = m.available_loras || [];
    const p = s.loras.primary || 'none';
    if (p === 'auto_lightx2v' && !loras.some(l => l.filename.toLowerCase().includes('fl2v_turbo_8step'))) return { pkgId: 'lora_lightx2v_fl2va_8step', label: '未下载 LightX2V 8步 LoRA · 去补齐' };
    if (p === 'auto_anyflow2' && !loras.some(l => l.filename.toLowerCase().includes('anyflow'))) return { pkgId: 'lora_anyflow2_ref2va_4step', label: '未下载 AnyFlow2 LoRA · 去补齐' };
    if (p === 'auto_pika' && !loras.some(l => l.filename.toLowerCase().includes('pika'))) return { pkgId: 'lora_pika_fl2va_6step', label: '未下载 Pika 6步 LoRA · 去补齐' };
  }
  if (slotKey === 'upscale') {
    const lus = m.available_latent_upscalers || [];
    if (t !== 'image' && s.upscale.latent === '3d_conv_v1' && !lus.some(u => u.variant === '3d_conv_v1' || String(u.filename || '').toLowerCase().includes('3d_conv'))) return { pkgId: 'latent_upscaler_3d_conv', label: '未下载 3D-Conv 二采模型 · 去补齐' };
    if (t !== 'image' && s.upscale.latent === 'lms_v01' && !lus.some(u => u.variant === 'lms_v01' || String(u.filename || '').toLowerCase().includes('lms'))) return { pkgId: 'latent_upscaler_lms_v01', label: '未下载 LMS v0.1 二采模型 · 去补齐' };
    const pxPkg = { relayvsr: 'relayvsr_x2_dit', 'relayvsr-x4': 'relayvsr_x4_dit', 'seedvr2-3b': 'seedvr2_3b_dit', 'seedvr2-7b': 'seedvr2_7b_sharp_dit' }[s.upscale.pixel];
    if (pxPkg && _pwCatalogInstalled(pxPkg) === false) return { pkgId: pxPkg, label: `未下载 ${s.upscale.pixel} · 去模型管家补齐` };
  }
  return null;
}

function _pwCollectRequiredModels(slotsObj) {
  const s = slotsObj || _pwState.slots;
  const req = [];
  const push = v => { if (v && !req.includes(v)) req.push(v); };
  if (s.base.checkpoint && s.base.checkpoint !== 'auto') push(s.base.checkpoint);
  if (s.sampling.dwd_adapter === 'auto_pih3') push('adapter_pih3_4step_dwd');
  const loraMap = { auto_lightx2v: 'lora_lightx2v_fl2va_8step', auto_anyflow2: 'lora_anyflow2_ref2va_4step', auto_pika: 'lora_pika_fl2va_6step' };
  if (s.loras.primary && s.loras.primary !== 'none') push(loraMap[s.loras.primary] || s.loras.primary);
  if (s.loras.secondary) push(s.loras.secondary);
  (s.loras.extra || []).forEach(x => { if (x && x.file) push(x.file); });
  if (s.upscale.latent === '3d_conv_v1') push('latent_upscaler_3d_conv');
  if (s.upscale.latent === 'lms_v01') push('latent_upscaler_lms_v01');
  const pxPkg = { relayvsr: 'relayvsr_x2_dit', 'relayvsr-x4': 'relayvsr_x4_dit', 'seedvr2-3b': 'seedvr2_3b_dit', 'seedvr2-7b': 'seedvr2_7b_sharp_dit' }[s.upscale.pixel];
  if (pxPkg) push(pxPkg);
  if (s.bonus.controlnet && s.bonus.controlnet !== 'off') push('controlnet_union_v2_int8');
  return req;
}

function _pwCheckPresetMissing(presetObj) {
  if (!presetObj) return null;
  const sl = presetObj.slots?.base ? _pwMakeSlots(presetObj.slots) : null;
  if (sl) {
    for (const k of ['base', 'sampling', 'loras', 'upscale']) {
      const m = _pwCheckSlotMissing(k, sl);
      if (m) return m;
    }
  }
  const st = _pwGetStatus();
  const cat = st?.models?.catalog || [];
  const loras = (st?.models?.available_loras || []).map(l => String(l.filename || '').toLowerCase());
  const reqs = Array.isArray(presetObj.required_models) ? presetObj.required_models : (presetObj.params?.referenced_models || []);
  for (const r of reqs) {
    const cItem = cat.find(x => x.id === r);
    if (cItem && !cItem.installed) return { pkgId: cItem.id, label: `缺少配套模型 (${cItem.name || cItem.id}) · 点此去模型管家补齐` };
    if (!cItem && String(r).toLowerCase().endsWith('.safetensors') && !loras.some(fn => fn.includes(String(r).toLowerCase()))) {
      return { pkgId: '', label: `缺少配套权重 ${r} · 点此打开模型管家查看` };
    }
  }
  return null;
}

function _pwEnforceFoolproofing() {
  const s = _pwState.slots;
  const notices = [];
  const t = s.base.target_task || 'video';
  if (t === 'image') {
    if (s.upscale.latent && s.upscale.latent !== 'off') {
      s.upscale.latent = 'off';
      notices.push('超清生图模式不需要视频潜空间二采，已自动关闭二采仅保留像素超分。');
    }
    if (s.sampling.dwd_adapter) { s.sampling.dwd_adapter = ''; s.sampling.preset = 'image_native'; s.sampling.sampler = 'auto'; s.sampling.steps = 6; }
  }
  if (t === 'swap' && (s.base.submode === 'viggle_swap' || s.base.submode === 'viggle_edit')) {
    if ((s.loras.primary && s.loras.primary !== 'none') || s.loras.secondary || (s.loras.extra || []).length) {
      s.loras.primary = 'none'; s.loras.secondary = ''; s.loras.extra = [];
      notices.push('Viggle Remake 底座自带 6 步架构，不支持外挂视频加速 LoRA，已自动清空槽 ③ 防止冲突。');
    }
    s.sampling.dwd_adapter = '';
  }
  if (t === 'video' && s.sampling.dwd_adapter === 'auto_pih3') {
    s.base.dit_quant = 'int8'; s.sampling.sampler = 'piflow'; s.sampling.steps = 4; s.sampling.window_mode = 'off';
    s.loras.primary = 'none'; s.loras.secondary = ''; s.loras.extra = [];
    notices.push('已开启 pi-H3 4步 DWD 免解码秒出：自动锁定 INT8 底座 + 单次直出，并卸下其它 LoRA 防止花屏。');
  }
  if (Number(s.sampling.cfg || 1) > 1.0 && s.sampling.window_mode === 'auto' && t !== 'image') {
    s.sampling.window_mode = 'off';
    notices.push('CFG > 1.0 要求单次直出不切滑窗，已自动将分窗模式调整为单次直出。');
  }
  _pwState.guardNotices = notices;
}

function _pwIsSlotMounted(slotKey) {
  const s = _pwState.slots;
  if (slotKey === 'base' || slotKey === 'sampling' || slotKey === 'hardware') return true;
  if (slotKey === 'loras') return !!(s.loras.primary && s.loras.primary !== 'none') || !!s.loras.secondary || (s.loras.extra || []).some(x => x && x.file);
  if (slotKey === 'upscale') return ((s.base.target_task || 'video') !== 'image' && s.upscale.latent && s.upscale.latent !== 'off') || !!(s.upscale.pixel && s.upscale.pixel !== 'off');
  return false;
}

function _pwSlotSummary(slotKey, customSlots = null) {
  const s = customSlots || _pwState.slots;
  const t = s.base.target_task || 'video';
  if (slotKey === 'base') {
    const subMap = {
      video: { fl2va: '首尾帧 FL2VA', standard: '单图/文生视频', multiref: '多图锁脸 Ref2VA', inpaint: '局部重绘', extend: '尾帧故事续拍' },
      image: { standard: '原生 H3-Image 生图', inpaint: '生图局部重绘' },
      swap:  { ref2va: 'Ref2VA 经典换人', viggle_swap: 'Viggle 6步换人', viggle_edit: 'Viggle 视频编辑' },
    };
    return {
      main: subMap[t]?.[s.base.submode] || s.base.submode,
      sub: s.base.checkpoint && s.base.checkpoint !== 'auto' ? s.base.checkpoint : '自动匹配最佳底模',
      chips: [s.base.aspect || '16:9', t === 'image' ? String(s.base.mp || '4mp').toUpperCase() : `${s.base.mp || '0.98'}MP`, ...(t !== 'image' ? [`${s.base.seconds || 5}s`] : []), s.base.dit_quant !== 'auto' ? s.base.dit_quant.toUpperCase() : '精度自动'],
    };
  }
  if (slotKey === 'sampling') {
    if (t === 'image') {
      const stp = Number(s.sampling.steps) || 6;
      return { main: `H3-Image ${stp}步 PDD`, sub: `采样器 ${s.sampling.sampler || 'auto'} · CFG ${s.sampling.cfg ?? 1.0}`, chips: [`${stp}步`, `CFG ${s.sampling.cfg ?? 1.0}`] };
    }
    const pr = _PW_SAMPLING_PRESETS.find(p => p.id === s.sampling.preset);
    const stepLbl = s.sampling.knots ? `${Math.max(1, s.sampling.knots.split(',').length - 1)}步曲线` : `${s.sampling.steps || '自动'}步`;
    return {
      main: pr ? pr.name : `${s.sampling.sampler || 'euler'} · ${stepLbl}`,
      sub: s.sampling.preset === 'czx15' ? '渐进 Sigma 曲线 · Spark τ=1.3' : `采样器 ${(s.sampling.sampler || 'auto').toUpperCase()} · CFG ${s.sampling.cfg ?? 1.0}`,
      chips: [stepLbl, s.sampling.shift ? `Shift ${s.sampling.shift}` : (s.sampling.knots ? '自定义Sigma' : '默认曲线'), s.sampling.step_cache !== 'off' ? `Cache:${s.sampling.step_cache}` : `Spark:${s.sampling.spark_mode || 'on'}`],
    };
  }
  if (slotKey === 'loras') {
    const mounted = !!(s.loras.primary && s.loras.primary !== 'none') || !!s.loras.secondary || (s.loras.extra || []).some(x => x && x.file);
    if (!mounted) return { main: '未挂载 · 直跳过此步', sub: '可从下方拖入或单击挂载加速/风格 LoRA', chips: [] };
    const pMap = { auto_lightx2v: 'LightX2V 8步', auto_anyflow2: 'AnyFlow2 4步', auto_pika: 'Pika 6步', auto: '自动匹配加速' };
    const names = [];
    if (s.loras.primary && s.loras.primary !== 'none') names.push(`${pMap[s.loras.primary] || s.loras.primary} ×${s.loras.primary_strength ?? 1.0}`);
    if (s.loras.secondary) names.push(`副: ${s.loras.secondary} ×${s.loras.secondary_strength ?? 0.8}`);
    const extraCnt = (s.loras.extra || []).filter(x => x && x.file).length;
    return {
      main: names[0] || '已挂载多 LoRA',
      sub: names.length > 1 ? names.slice(1).join(' / ') : '可继续叠挂副/风格 LoRA',
      chips: [...(s.loras.primary !== 'none' ? [`主权重 ${s.loras.primary_strength ?? 1.0}`] : []), ...(s.loras.secondary ? ['含副 LoRA'] : []), ...(extraCnt ? [`+${extraCnt} 叠挂`] : [])],
    };
  }
  if (slotKey === 'upscale') {
    const hasL = t !== 'image' && s.upscale.latent && s.upscale.latent !== 'off';
    const hasP = !!(s.upscale.pixel && s.upscale.pixel !== 'off');
    if (!hasL && !hasP) return { main: '未挂载 · 直出基础画质', sub: '从下方拖入潜空间二采或像素超分即可高清放大', chips: [] };
    const parts = [];
    const chips = [];
    if (hasL) { parts.push(`二采 ${s.upscale.latent === 'lms_v01' ? 'LMS v0.1' : '3D-Conv v1'}`); chips.push(`二采 ${s.upscale.latent_scale || 2}×`, s.upscale.latent_mode || 'split'); }
    if (hasP) {
      const pxMap = { relayvsr: 'RelayVSR ×2', 'relayvsr-x4': 'RelayVSR ×4', 'seedvr2-3b': 'SeedVR2 3B', 'seedvr2-7b': 'SeedVR2 7B' };
      parts.push(pxMap[s.upscale.pixel] || s.upscale.pixel);
      chips.push(s.upscale.pixel_tile > 0 ? `分块 ${s.upscale.pixel_tile}` : '整帧超分');
    }
    return { main: parts.join(' + '), sub: '将在生成后自动衔接放大管线', chips };
  }
  const vpMap = { auto: '显存自动保护', low_vram: '8-12G 防爆流式', quality: '高画质优先', speed: '速度优先' };
  const vcMap = { auto: '编码自动', h264_nvenc: 'NVENC 硬编', libx264: 'CPU libx264' };
  const audMap = { generate: '原生有声', forced: '继承原声', none: '静音省显存' };
  return {
    main: vpMap[s.hardware.vram_policy] || '显存自动保护',
    sub: t === 'image' ? '生图防爆与元数据保护已就绪' : `${vcMap[s.hardware.video_codec] || '编码自动'} · ${audMap[s.hardware.audio_mode] || '原生有声'}`,
    chips: [s.hardware.refiner_residency === 'host' ? 'Host 卸载' : '驻留自动', ...(t !== 'image' ? [vcMap[s.hardware.video_codec] || '编码自动', audMap[s.hardware.audio_mode] || '原生有声'] : []), s.hardware.metadata_mode === 'sidecar' ? 'Sidecar 防长词崩' : '内嵌元数据'],
  };
}

function _pwCompileToV2Payload(customSlots = null) {
  const s = customSlots || _pwState.slots;
  const t = s.base.target_task || 'video';
  const params = {
    prefer_role: s.base.prefer_role || (s.base.submode === 'multiref' ? 'ref2va' : 'fl2va'),
    checkpoint: s.base.checkpoint || 'auto', dit_quant: s.base.dit_quant || 'auto',
    aspect: s.base.aspect || (t === 'image' ? '9:16' : '16:9'),
    lora: s.loras.primary || 'none', lora_strength: Number(s.loras.primary_strength ?? 1.0),
    lora2: s.loras.secondary || '', lora2_strength: Number(s.loras.secondary_strength ?? 0.8),
    extra_loras: (s.loras.extra || []).filter(x => x && x.file).map(x => ({ file: x.file, strength: Number(x.strength ?? 0.8), mode: x.mode || 'auto' })),
    dwd_adapter: s.sampling.dwd_adapter || '', sampler: s.sampling.sampler || 'auto',
    steps: Number(s.sampling.steps ?? 0), cfg: Number(s.sampling.cfg ?? 1.0),
    shift: s.sampling.shift || '', knots: s.sampling.knots || '',
    spark_mode: s.sampling.spark_mode || 'on', spark_tau: s.sampling.spark_tau ?? null,
    spark_warmup: s.sampling.spark_warmup ?? null, spark_min_rows: s.sampling.spark_min_rows ?? null,
    step_cache: s.sampling.step_cache || 'off', spectral: s.sampling.spectral || 'off',
    window_mode: s.sampling.window_mode || 'auto',
    latent_upscaler: t === 'image' ? 'off' : (s.upscale.latent || 'off'),
    latent_upscaler_mode: s.upscale.latent_mode || 'split', latent_upscaler_scale: Number(s.upscale.latent_scale || 2.0),
    latent_upscaler_denoise: Number(s.upscale.latent_denoise ?? 0.45),
    upscaler: s.upscale.pixel || 'off', upscaler_scale: Number(s.upscale.pixel_scale || 2.0),
    upscaler_detail: Number(s.upscale.pixel_detail ?? 1.0), upscaler_color_fix: s.upscale.pixel_color_fix || 'lab',
    upscaler_tile: Number(s.upscale.pixel_tile || 0),
    vram_policy: s.hardware.vram_policy || 'auto', refiner_residency: s.hardware.refiner_residency || 'auto',
    video_codec: s.hardware.video_codec || 'auto', audio_mode: s.hardware.audio_mode || 'generate',
    metadata_mode: s.hardware.metadata_mode || 'embed', preload_codecs: s.hardware.preload_codecs || 'auto',
    controlnet: t === 'image' ? 'off' : (s.bonus.controlnet || 'off'),
  };
  if (t === 'video') { params.video_submode = s.base.submode || 'standard'; params.mp = s.base.mp || '0.98'; params.seconds = Number(s.base.seconds) || 5; }
  else if (t === 'image') { params.image_submode = s.base.submode || 'standard'; params.megapixels = s.base.mp || '4mp'; }
  else { params.swap_engine = s.base.submode || 'ref2va'; params.mp = s.base.mp || '0.98'; }

  let recVram = 12;
  if (s.hardware.vram_policy === 'low_vram') recVram = 8;
  else if (s.upscale.pixel === 'seedvr2-7b' || s.sampling.preset === 'czx15' || s.sampling.preset === 'native25') recVram = 24;
  else if (s.upscale.latent !== 'off' || s.upscale.pixel !== 'off' || s.base.mp === '1.5' || s.base.mp === '2.0') recVram = 16;

  return { schema_version: 2, target_task: t, recommended_vram_gb: recVram, required_models: _pwCollectRequiredModels(s), slots: _pwClone(s), params };
}

function _pwHydrateFromRecipe(recipe) {
  if (!recipe || typeof recipe !== 'object') return;
  const p = recipe.params || {};
  if (recipe.slots && typeof recipe.slots === 'object' && recipe.slots.base) {
    _pwState.slots = _pwMakeSlots(recipe.slots);
  } else {
    const t = ['video', 'image', 'swap'].includes(recipe.target_task) ? recipe.target_task : (p.prefer_role === 'image' ? 'image' : 'video');
    const sub = t === 'image' ? (p.image_submode || 'standard') : (t === 'swap' ? (p.swap_engine || 'ref2va') : (p.video_submode || (p.prefer_role === 'fl2va' ? 'fl2va' : (p.prefer_role === 'ref2va' ? 'multiref' : 'standard'))));
    let preset = 'custom';
    if (p.dwd_adapter === 'auto_pih3') preset = 'pih3_dwd';
    else if (p.knots === _PW_CZX15_KNOTS || recipe.id === 'builtin_czx15') preset = 'czx15';
    else if (p.lora === 'auto_lightx2v') preset = 'lightx2v8';
    else if (p.lora === 'auto_anyflow2') preset = 'anyflow4';
    else if (p.lora === 'auto_pika' || p.knots === PIKA_6STEP_KNOTS) preset = 'pika6';
    else if (Number(p.steps) >= 20 && (!p.lora || p.lora === 'none')) preset = 'native25';
    _pwState.slots = _pwMakeSlots({
      base: { target_task: t, submode: sub, prefer_role: p.prefer_role || (sub === 'multiref' ? 'ref2va' : 'fl2va'), checkpoint: p.checkpoint || 'auto', dit_quant: p.dit_quant || p.prefer_precision || 'auto', aspect: p.aspect || (t === 'image' ? '9:16' : '16:9'), mp: t === 'image' ? (p.megapixels || '4mp') : (p.mp || '0.98'), seconds: Number(p.seconds) || 5 },
      sampling: { preset, sampler: p.sampler || 'auto', steps: Number(p.steps ?? 0), cfg: Number(p.cfg ?? 1.0), shift: p.shift || '', knots: p.knots || '', dwd_adapter: p.dwd_adapter || '', spark_mode: p.spark_mode || 'on', spark_tau: p.spark_tau ?? null, spark_warmup: p.spark_warmup ?? null, spark_min_rows: p.spark_min_rows ?? null, step_cache: p.step_cache || 'off', spectral: p.spectral || 'off', window_mode: p.window_mode || 'auto' },
      loras: { primary: p.lora || 'none', primary_strength: Number(p.lora_strength ?? 1.0), secondary: p.lora2 || '', secondary_strength: Number(p.lora2_strength ?? 0.8), extra: Array.isArray(p.extra_loras) ? p.extra_loras.map(x => ({ ...x })) : [] },
      upscale: { latent: p.latent_upscaler || 'off', latent_mode: p.latent_upscaler_mode || 'split', latent_scale: Number(p.latent_upscaler_scale || 2.0), latent_denoise: Number(p.latent_upscaler_denoise ?? 0.45), pixel: p.upscaler || 'off', pixel_scale: Number(p.upscaler_scale || 2.0), pixel_detail: Number(p.upscaler_detail ?? 1.0), pixel_color_fix: p.upscaler_color_fix || 'lab', pixel_tile: Number(p.upscaler_tile || 0) },
      hardware: { vram_policy: p.vram_policy || _pwGetStatus()?.config?.vram_policy || 'auto', refiner_residency: p.refiner_residency || 'auto', video_codec: p.video_codec || _pwGetStatus()?.config?.video_codec || 'auto', audio_mode: p.audio_mode || 'generate', metadata_mode: p.metadata_mode || 'embed', preload_codecs: p.preload_codecs || 'auto' },
      bonus: { controlnet: p.controlnet || 'off', inpaint: sub === 'inpaint', extend: sub === 'extend' },
    });
  }
  _pwEnforceFoolproofing();
}

function _pwHydrateFromWorkspace(targetTask) {
  const t = ['video', 'image', 'swap'].includes(targetTask) ? targetTask : (['video', 'image', 'swap'].includes(store.task) ? store.task : 'video');
  const cfg = _pwGetStatus()?.config || {};
  const st = state[t] || state.video;
  if (store.mode === 'beginner' && st.activePreset) {
    _pwHydrateFromRecipe(st.activePreset);
    const apId = st.activePreset.id || '';
    _pwState.activeSceneId = _PW_SCENE_CARDS.some(c => c.id === apId) ? apId : '';
    _pwState.activeSavedId = _pwGetRecipes().some(r => r.id === apId) ? apId : '';
    _pwState.slots.base.aspect = ['custom', 'source', 'auto'].includes(st.aspect) ? _pwState.slots.base.aspect : (st.aspect || _pwState.slots.base.aspect);
    if (t === 'video') { _pwState.slots.base.seconds = Number(st.seconds) || _pwState.slots.base.seconds; _pwState.slots.hardware.audio_mode = st.audioMode || 'generate'; }
    return;
  }
  _pwState.activeSceneId = ''; _pwState.activeSavedId = '';
  const pfx = t === 'image' ? 'pi' : (t === 'swap' ? 'ps' : 'pv');
  const gVal = (id, fb) => document.getElementById(id)?.value ?? fb;
  const knots = String(gVal(pfx + 'Knots', '') || '').trim();
  const dwd = t === 'video' ? String(gVal('pvDwd', '') || '') : '';
  const lora = st.lora || (t === 'image' ? 'none' : 'auto');
  let preset = t === 'image' ? 'image_native' : 'pika6';
  if (dwd) preset = 'pih3_dwd';
  else if (knots === _PW_CZX15_KNOTS) preset = 'czx15';
  else if (String(lora).toLowerCase().includes('lightx2v') || String(lora).toLowerCase().includes('fl2v_turbo_8step')) preset = 'lightx2v8';
  else if (String(lora).toLowerCase().includes('anyflow')) preset = 'anyflow4';
  else if (Number(gVal(pfx + 'Steps', 0)) >= 20 && lora === 'none') preset = 'native25';

  _pwState.slots = _pwMakeSlots({
    base: {
      target_task: t, submode: t === 'swap' ? (st.engine || 'ref2va') : (st.submode || 'standard'),
      prefer_role: t === 'image' ? 'image' : (st.submode === 'multiref' ? 'ref2va' : 'fl2va'),
      checkpoint: gVal(pfx + 'Ckpt', 'auto'), dit_quant: gVal(pfx + 'DitQuant', 'auto'),
      aspect: ['custom', 'source', 'auto'].includes(st.aspect) ? (t === 'video' ? '16:9' : '9:16') : (st.aspect || '16:9'),
      mp: t === 'image' ? (st.mp === 'source' ? '4mp' : (st.mp || '4mp')) : (st.mp || '0.98'),
      seconds: t === 'video' ? (Number(st.seconds) || 5) : 5,
    },
    sampling: {
      preset, sampler: gVal(pfx + 'Sampler', 'auto'), steps: Number(gVal(pfx + 'Steps', t === 'image' ? 6 : 0)) || (t === 'image' ? 6 : 0),
      cfg: Number(gVal(pfx + 'Cfg', 1.0)) || 1.0, shift: String(gVal(pfx + 'Shift', '') || ''), knots, dwd_adapter: dwd,
      spark_mode: t === 'image' ? 'off' : gVal(pfx + 'Spark', 'on'),
      spark_tau: gVal(pfx + 'Tau', '') ? Number(gVal(pfx + 'Tau', '')) : null,
      spark_warmup: gVal(pfx + 'Warm', '') ? Number(gVal(pfx + 'Warm', '')) : null,
      spark_min_rows: gVal(pfx + 'MinRows', '') ? Number(gVal(pfx + 'MinRows', '')) : null,
      step_cache: t === 'image' ? 'off' : gVal(pfx + 'StepCache', 'off'),
      spectral: st.spectral || 'off', window_mode: t === 'image' ? 'off' : gVal(pfx + 'WinMode', 'auto'),
    },
    loras: {
      primary: lora === 'auto' ? 'auto_pika' : lora, primary_strength: Number(st.loraStr ?? (t === 'image' ? 0.8 : 1.0)),
      secondary: t === 'video' ? gVal('pvLora2', '') : '', secondary_strength: t === 'video' ? numOr(gVal('pvLora2Str', 0.8), 0.8) : 0.8,
      extra: Array.isArray(st.extraLoras) ? st.extraLoras.map(x => ({ ...x })) : [],
    },
    upscale: {
      latent: t === 'image' ? 'off' : (st.latentUpscaler || 'off'), latent_mode: st.latentUpscalerMode || 'split',
      latent_scale: Number(st.latentUpscalerScale || 2.0), latent_denoise: Number(st.latentUpscalerDenoise ?? 0.45),
      pixel: st.upscaler || 'off', pixel_scale: Number(st.upscalerScale || 2.0), pixel_detail: Number(st.upscalerDetail ?? 1.0),
      pixel_color_fix: st.upscalerColorFix || 'lab', pixel_tile: Number(st.upscalerTile || 0),
    },
    hardware: {
      vram_policy: cfg.vram_policy || 'auto', refiner_residency: gVal(pfx + 'RefinerRes', 'auto'),
      video_codec: cfg.video_codec || 'auto', audio_mode: t === 'video' ? (st.audioMode || 'generate') : (t === 'image' ? 'none' : 'generate'),
      metadata_mode: gVal(pfx + 'MetaMode', 'embed'),
    },
    bonus: { controlnet: t === 'image' ? 'off' : (st.controlnet || 'off'), refmod: (st.refmods || []).length > 0, inpaint: st.submode === 'inpaint', extend: st.submode === 'extend' },
  });
  _pwEnforceFoolproofing();
}

function _pwOriginMeta(rec) {
  const o = String(rec?.origin || rec?.source || 'builtin').toLowerCase();
  if (o === 'pro_capture') return { label: '专业模式打包', cls: 'origin-pro' };
  if (o === 'comfyui') return { label: 'ComfyUI 提取', cls: 'origin-comfy' };
  if (o === 'workshop' || o === 'workshop_v2') return { label: '工坊定制', cls: 'origin-pro' };
  if (o === 'tela_preset_v2' || o === 'imported') return { label: '分享导入', cls: 'origin-comfy' };
  return { label: '官方推荐', cls: '' };
}

/* ================= GLOBAL MODALS HOST (SAVE / UNIVERSAL IMPORT / EIGA) ================= */

function _pwEnsureGlobalModals() {
  const host = document.getElementById('pwGlobalModalsHost');
  if (!host || host.dataset?.mounted === '1') return;
  if (host.dataset) host.dataset.mounted = '1';
  host.innerHTML = `
    <div class="pw-modal-mask hidden" id="pwSaveModal" onclick="pwCloseSaveModal()">
      <div class="pw-modal-box" onclick="event.stopPropagation()">
        <div class="pw-sec-hd"><span class="pw-sec-title" id="pwSaveModalTitle" style="font-size:15px;">💾 打包保存到我的配置夹（通用协议 v2）</span><button type="button" class="btn btn-sm" onclick="pwCloseSaveModal()">关闭</button></div>
        ${_pwField('配置名称', '<input type="text" id="pwSaveName" placeholder="例如：我的 5090 电影 15步+超分" />')}
        ${_pwField('备注说明（方便以后回看或分享给粉丝）', '<input type="text" id="pwSaveDesc" placeholder="例如：适合夜景人物特写，15步光影稳" />')}
        <div class="pw-knobs-grid">
          ${_pwField('场景标签（用逗号分隔）', '<input type="text" id="pwSaveTags" placeholder="电影感, 15步渐进, 5090满血" />')}
          ${_pwField('创作者署名（可选，分享卡展示）', '<input type="text" id="pwSaveAuthor" placeholder="例如：你的昵称 / UP主名" />')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;">
          <button type="button" class="btn" onclick="pwExportCurrentJson()">📤 顺手导出 .tela-preset.json</button>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn" onclick="pwCloseSaveModal()">取消</button>
            <button type="button" class="btn btn-blue" onclick="pwConfirmSavePreset()">确认保存</button>
          </div>
        </div>
      </div>
    </div>

    <div class="pw-modal-mask hidden" id="pwImportModal" onclick="pwCloseImportModal()">
      <div class="pw-modal-box" style="width:min(640px,95vw);" onclick="event.stopPropagation()">
        <div class="pw-sec-hd"><span class="pw-sec-title" style="font-size:15.5px;">📥 万能配置导入（Tela 分享卡 + ComfyUI 工作流）</span><button type="button" class="btn btn-sm" onclick="pwCloseImportModal()">关闭</button></div>
        <div class="pw-sec-hint" style="font-size:12px;color:var(--ink-2);line-height:1.5;">不用区分格式：拖入或粘贴别人的 <b>.tela-preset.json</b> 配置卡，或者 <b>ComfyUI 工作流 JSON</b>，系统自动提取 Sigmas 曲线、Spark、叠挂 LoRA 与超分，直接变成新手可用配置卡！</div>
        <div class="pw-import-drop" id="pwModalImportDrop" ondragover="pwOnModalImportDragOver(event)" ondragleave="pwOnModalImportDragLeave()" ondrop="pwOnModalImportDrop(event)" onclick="pwTriggerImportPick()">
          <span>📂 拖入 <b>.tela-preset.json</b> 或 <b>ComfyUI .json</b> 文件，或点此选择文件</span>
          <span class="btn btn-sm btn-blue">选择文件</span>
        </div>
        <input type="file" id="pwImportFileInput" accept=".json,.tela-preset.json" class="hidden" onchange="pwHandleImportFile(event)" />
        ${_pwField('或直接粘贴 JSON 文本（支持 ComfyUI API / 工作流 JSON）', '<textarea id="pwImportJsonText" class="mono" rows="5" style="width:100%;padding:8px;border-radius:9px;border:1px solid var(--line);background:var(--soft);font-size:11.5px;" placeholder="把 .tela-preset.json 或 ComfyUI JSON 粘贴在这里，再点「解析识别」..."></textarea>')}
        <div id="pwImportPreviewBox"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn" onclick="pwParseImportTextarea()">🔍 解析识别 JSON</button>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn" onclick="pwCloseImportModal()">取消</button>
            <button type="button" class="btn btn-blue" id="pwBtnCommitImport" disabled onclick="pwCommitUniversalImport()">保存并立即套用</button>
          </div>
        </div>
      </div>
    </div>

    <div class="pw-modal-mask hidden" id="pwEigaModal" onclick="pwCloseEigaModal()">
      <div class="pw-modal-box" onclick="event.stopPropagation()">
        <div class="pw-sec-hd"><span class="pw-sec-title" style="font-size:15.5px;">🎬 用这套配置，去 Eiga · 一幕 拍整部短片</span><button type="button" class="btn btn-sm" onclick="pwCloseEigaModal()">关闭</button></div>
        <div class="pw-sec-hint" style="font-size:12.5px;color:var(--ink-2);line-height:1.6;">未检测到本机运行中的 <b>Eiga · 一幕</b>（端口 <code class="mono">18473</code>）。你的配置已遵循跨平台通用协议 v2，启动 Eiga 后可直接共享同一份 <code class="mono">studio_recipes.json</code>，把这套单镜配方放大到整部短片生产：</div>
        <div class="pw-eiga-steps">
          <div class="pw-eiga-step"><b>1. AI 导演拆剧本</b>一句话或小说自动拆成完整分镜表与运镜节奏。</div>
          <div class="pw-eiga-step"><b>2. 角色三视图锁脸</b>固定全剧主角三视图、场景空镜与道具锚点。</div>
          <div class="pw-eiga-step"><b>3. 多镜批量套用当前配方</b>一键把这套 5 槽流水线套用到几十个镜头自动跑片。</div>
          <div class="pw-eiga-step"><b>4. OpenFilm 自动成片</b>自动配音、对齐字幕、加转场剪辑成完整成片。</div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;">
          <button type="button" class="btn" onclick="pwExportCurrentJson()">📤 先导出 .tela-preset.json 备份</button>
          <a class="btn btn-blue" href="https://eigafilm.com" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">前往 Eiga · 一幕 官网 (eigafilm.com) ➔</a>
        </div>
      </div>
    </div>`;
}

/* ================= GUIDED STEP-BY-STEP BEGINNER WIZARD ================= */

function _pwGetBeginnerCardsForTask(t) {
  const builtins = t === 'video' ? _PW_SCENE_CARDS : (_PW_EXTRA_TASK_CARDS[t] || []);
  const customs = _pwGetRecipes().filter(r => !r.builtin && (r.target_task || 'video') === t);
  return { builtins, customs };
}

function _pwPresetSubmode(preset, t) {
  const s = preset?.slots?.base;
  if (s?.submode) return String(s.submode);
  const p = preset?.params || {};
  if (t === 'swap') return String(p.swap_engine || 'ref2va');
  if (t === 'image') return String(p.image_submode || 'standard');
  return String(p.video_submode || (p.prefer_role === 'ref2va' ? 'multiref' : 'standard'));
}

function _pwPresetNeedsMedia(preset, t) {
  if (t === 'swap') return true;
  const sub = _pwPresetSubmode(preset, t);
  if (t === 'image') return sub === 'inpaint';
  return ['fl2va', 'multiref', 'inpaint', 'extend', 'dub'].includes(sub);
}

function _pwPresetPrepTag(preset, t) {
  if (t === 'swap') return '需传照片视频';
  const sub = _pwPresetSubmode(preset, t);
  if (t === 'image') return sub === 'inpaint' ? '需传底图遮罩' : '写词即出';
  if (sub === 'fl2va') return '需传首尾帧';
  if (sub === 'multiref') return '需传角色图';
  if (sub === 'inpaint') return '需传视频遮罩';
  if (sub === 'extend') return '需传前续视频';
  return '写词即出';
}

function _pwCleanMissLabel(miss) {
  return String(miss?.label || '').replace(/\s*·\s*(点此)?(去模型管家补齐|去补齐|打开模型管家查看).*$/, '').trim();
}

function _pwWizStepsFor(t) {
  const ap = state[t]?.activePreset || null;
  const needMedia = _pwPresetNeedsMedia(ap, t);
  if (t === 'swap') return [{ key: 'media', label: '传照片和视频' }, { key: 'prompt', label: '换人说明' }, { key: 'finish', label: '画幅与时长' }];
  if (t === 'image') return needMedia
    ? [{ key: 'media', label: '上传底图遮罩' }, { key: 'prompt', label: '描述修改内容' }, { key: 'finish', label: '构图画幅' }]
    : [{ key: 'prompt', label: '描述想画的画面' }, { key: 'finish', label: '构图画幅' }];
  return needMedia
    ? [{ key: 'media', label: '上传素材' }, { key: 'prompt', label: '写画面描述' }, { key: 'finish', label: '画幅与时长' }]
    : [{ key: 'prompt', label: '写画面描述' }, { key: 'finish', label: '画幅与时长' }];
}

function _pwRenderChooseRow(t, item, isCustom, gpu) {
  const id = item.id;
  const title = isCustom ? item.name : item.title;
  const icon = isCustom ? '📁' : (item.icon || '⚡');
  const desc = item.desc || (Array.isArray(item.scene_tags) ? item.scene_tags.join(' · ') : '通用配置方案');
  const isRec = !isCustom && (item.tiers || []).includes(gpu.tier);
  const om = isCustom ? _pwOriginMeta(item) : null;
  const miss = _pwCheckPresetMissing(item);
  const prep = _pwPresetPrepTag(item, t);
  const active = state[t]?.activePreset?.id === id;
  return `<button type="button" class="bw-preset-row ${active ? 'active' : ''}" onclick="pwApplyPresetToBeginner('${t}','${esc(id)}')">
    <div class="bw-row-ico">${esc(icon)}</div>
    <div class="bw-row-body">
      <div class="bw-row-top">
        <span class="bw-row-title">${esc(title)}</span>
        ${isRec ? '<span class="pw-gpu-rec-badge">★ 显卡推荐</span>' : ''}
        ${om ? `<span class="bp-source-badge ${om.cls}">${esc(om.label)}</span>` : ''}
        ${miss ? '<span class="bw-row-miss">⚠ 缺权重</span>' : ''}
      </div>
      <div class="bw-row-desc">${esc(desc)}</div>
    </div>
    <span class="bw-row-prep">${esc(prep)} ➔</span>
  </button>`;
}

function _pwHasOptionalMedia(t) {
  if (t === 'video') return !!state.video?.singlePath;
  if (t === 'image') return (state.image?.refs || []).length > 0;
  return false;
}

function _pwPromptSummaryText(t) {
  if (t === 'swap') {
    const parts = [];
    if (state.swap?.rolePath) parts.push('角色照 ✓');
    if (state.swap?.vidPath) parts.push('原视频 ✓');
    const txt = (state.swap?.roleDesc || state.swap?.customPrompt || '').trim();
    if (txt) parts.push(txt.slice(0, 22));
    return parts.length ? parts.join(' · ') : '已准备好换人素材';
  }
  const raw = String((t === 'image' ? state.image?.prompt : state.video?.prompt) || '').trim();
  if (!raw) return '暂未填写画面描述（点此返回补充）';
  return raw.length > 34 ? `“${raw.slice(0, 34)}…”` : `“${raw}”`;
}

export function renderBeginnerPresetDocks() {
  const gpu = _pwDetectGpuTier();
  ['video', 'swap', 'image'].forEach(t => {
    const ap = state[t]?.activePreset || null;
    if (!ap) _pwState.begStep[t] = 'choose';
    const step = _pwState.begStep[t] || 'choose';
    const steps = _pwWizStepsFor(t);
    const needMedia = _pwPresetNeedsMedia(ap, t);
    const dock = document.getElementById('bPresetDock-' + t);

    if (dock) {
      if (step === 'choose' || !ap) {
        const { builtins, customs } = _pwGetBeginnerCardsForTask(t);
        dock.innerHTML = `
          <div class="card bw-start-card" ondragover="pwOnBegDockDragOver(event)" ondragleave="pwOnBegDockDragLeave(event)" ondrop="pwOnBegDockDrop(event,'${t}')">
            <div class="bw-start-hd">
              <div>
                <div class="bw-start-title">入口一 · 选一个现成配置，直接开始</div>
                <div class="bw-start-sub">选好后一步一步跟着填，不用研究任何底层参数</div>
              </div>
              <span class="bw-gpu-tag">${esc(gpu.badge.split('·')[0].trim())}</span>
            </div>
            ${customs.length ? `<div class="bw-list-cap">📁 我的配置 / 已导入 (${customs.length})</div><div class="bw-preset-list">${customs.map(r => _pwRenderChooseRow(t, r, true, gpu)).join('')}</div>` : ''}
            <div class="bw-list-cap">✨ 精选配置清单</div>
            <div class="bw-preset-list">${builtins.map(c => _pwRenderChooseRow(t, c, false, gpu)).join('')}</div>
            <button type="button" class="bw-import-bar" onclick="pwOpenUniversalImporter('${t}')">
              <span>📥 导入别人分享的配置卡或 ComfyUI 工作流</span>
              <span class="sub">点此选择或直接拖入 .json</span>
            </button>
            <div class="bw-manual-box">
              <div class="bw-manual-txt">
                <div class="bw-manual-title">🛠️ 入口二 · 想自己手动搭配方案？</div>
                <div class="bw-manual-sub">自由挑选底模、采样流派、LoRA 或超分，配完直接回来一步步生成。</div>
              </div>
              <div class="bw-manual-ops">
                <button type="button" class="btn btn-sm btn-go-workshop" onclick="openPresetWorkshop('${t}')">⚡ 去配置工坊自己搭</button>
                <button type="button" class="btn btn-sm" onclick="setMode('pro', true)">去专业模式自由调参</button>
              </div>
            </div>
          </div>`;
      } else {
        const miss = _pwCheckPresetMissing(ap);
        const om = _pwOriginMeta(ap);
        const curIdx = Math.max(0, steps.findIndex(x => x.key === step));
        dock.innerHTML = `
          <div class="card bw-header-card">
            <div class="bw-active-bar">
              <div class="bw-active-l">
                <span class="bw-active-name">${esc(ap.icon || '⚡')} ${esc(ap.name || ap.title)}</span>
                <span class="bp-source-badge ${om.cls}">${esc(om.label)}${ap.author ? ` · ${esc(ap.author)}` : ''}</span>
              </div>
              <div class="bw-active-r">
                <button type="button" class="pw-icon-btn" onclick="openPresetWorkshop('${t}')" title="去配置工坊微调这套方案">微调</button>
                <button type="button" class="pw-icon-btn" onclick="pwWizBackToChoose('${t}')">换个方案</button>
              </div>
            </div>
            ${miss ? `<button type="button" class="bp-miss-bar" onclick="openModelsHighlight('${esc(miss.pkgId || '')}')"><span>⚠ ${esc(_pwCleanMissLabel(miss))}</span><span>去模型管家补齐 ➔</span></button>` : ''}
            <div class="bw-stepper">${steps.map((stObj, i) => {
              const cls = i < curIdx ? 'done' : (i === curIdx ? 'active' : '');
              return `${i > 0 ? '<span class="bw-step-line"></span>' : ''}<button type="button" class="bw-step-pill ${cls}" onclick="pwWizGo('${t}','${stObj.key}')"><span class="bw-step-dot">${i < curIdx ? '✓' : (i + 1)}</span><span>${esc(stObj.label)}</span></button>`;
            }).join('')}</div>
          </div>`;
      }
    }

    // Dynamic step number badge on prompt card
    const promptIdx = steps.findIndex(x => x.key === 'prompt');
    const pNumEl = document.getElementById(t === 'video' ? 'bVidPromptStepNum' : (t === 'image' ? 'bImgPromptStepNum' : ''));
    if (pNumEl && promptIdx >= 0) pNumEl.textContent = String(promptIdx + 1);

    // Media step nav
    const mNav = document.getElementById(`bWizNav-${t}-media`);
    if (mNav) {
      mNav.innerHTML = `
        <button type="button" class="btn" onclick="pwWizBackToChoose('${t}')">← 换个方案</button>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          ${t === 'swap' ? `<button type="button" class="btn btn-sm" onclick="pwWizGo('swap','finish')">跳过写词，直接选画幅</button>` : ''}
          <button type="button" class="btn btn-blue bw-next-btn" onclick="pwWizNext('${t}')">${t === 'swap' ? '下一步：换人说明 ➔' : '下一步：写画面描述 ➔'}</button>
        </div>`;
    }

    // Optional ref image toggle on text-first prompt step
    const optSlot = document.getElementById(t === 'video' ? 'bVidOptMediaSlot' : (t === 'image' ? 'bImgOptMediaSlot' : ''));
    if (optSlot) {
      if (!needMedia && step === 'prompt') {
        const opened = !!_pwState.begOptMediaOpen[t];
        const hasRef = _pwHasOptionalMedia(t);
        optSlot.innerHTML = `<button type="button" class="bw-opt-media-btn ${hasRef ? 'has-ref' : ''}" onclick="pwWizToggleOptMedia('${t}')">
          <span>${hasRef ? '✓ 已配参考图（点此收起或更换）' : (opened ? '▾ 收起可选参考图' : '+ 想顺便配一张参考图？（可选，不传就直接文字生成）')}</span>
        </button>`;
      } else {
        optSlot.innerHTML = '';
      }
    }

    // Prompt step nav
    const pNav = document.getElementById(`bWizNav-${t}-prompt`);
    if (pNav) {
      const nextLbl = t === 'image' ? '下一步：选构图画幅 ➔' : '下一步：选画幅和时长 ➔';
      const backLbl = needMedia ? '← 上一步' : '← 换个方案';
      pNav.innerHTML = `
        <button type="button" class="btn" onclick="pwWizPrev('${t}')">${backLbl}</button>
        <button type="button" class="btn btn-blue bw-next-btn" onclick="pwWizNext('${t}')">${nextLbl}</button>`;
    }

    // Final intent card
    const intent = document.getElementById('bIntentCard-' + t);
    if (intent) intent.innerHTML = _pwRenderBegIntentCard(t, steps.length);
  });

  // Sync wizard data attributes on #beginnerView
  const bv = document.getElementById('beginnerView');
  const curT = store.task || 'video';
  if (bv && bv.dataset) {
    bv.dataset.bwTask = curT;
    const isWiz = ['video', 'swap', 'image'].includes(curT);
    bv.dataset.bwStep = isWiz ? (_pwState.begStep[curT] || 'choose') : 'upscale';
    bv.dataset.bwOptMedia = isWiz && _pwState.begOptMediaOpen[curT] ? '1' : '0';
    const curAp = isWiz ? state[curT]?.activePreset : null;
    bv.dataset.bwMissing = (curAp && _pwCheckPresetMissing(curAp)) ? '1' : '0';
  }
  document.getElementById('bWizBackFinish')?.classList?.toggle('hidden', !['video', 'swap', 'image'].includes(curT));
  const syncNote = document.getElementById('bProSyncNote');
  if (syncNote && ['video', 'swap', 'image'].includes(curT)) syncNote.classList.add('hidden');
}

function _pwRenderBegIntentCard(t, stepCount = 2) {
  const st = state[t] || {};
  const sumBar = `<button type="button" class="bw-summary-bar" onclick="pwWizGo('${t}','prompt')">
    <span class="bw-sum-lbl">${t === 'swap' ? '素材与说明' : '画面描述'}</span>
    <span class="bw-sum-val">${esc(_pwPromptSummaryText(t))}</span>
    <span class="bw-sum-edit">修改</span>
  </button>`;
  if (t === 'video') {
    const aspects = [['16:9', '🖥️ 横屏 16:9'], ['9:16', '📱 竖屏 9:16'], ['21:9', '🎬 宽屏 21:9'], ['1:1', '⬜ 方形 1:1']];
    const durs = [[5, '5 秒'], [10, '10 秒'], [15, '15 秒']];
    const auds = [['generate', '🔊 原生有声'], ['none', '🔇 静音省显存']];
    return `<div class="card stack" style="gap:12px;">
      <div class="step-hd" style="margin-bottom:0;"><div class="step-t"><span class="step-n">${stepCount}</span>画幅、时长与声音</div><span class="sub">点下方即可生成</span></div>
      ${sumBar}
      <div class="bp-intent-group"><div class="lbl">画面方向</div><div class="bp-intent-row">${aspects.map(([v, l]) => `<button type="button" class="bp-pill-btn ${st.aspect === v ? 'active' : ''}" onclick="pwBegSetField('video','aspect','${v}')">${l}</button>`).join('')}</div></div>
      <div class="bp-intent-group"><div class="lbl">视频时长</div><div class="bp-intent-row">${durs.map(([v, l]) => `<button type="button" class="bp-pill-btn ${Number(st.seconds) === v ? 'active' : ''}" onclick="pwBegSetField('video','seconds',${v})">${l}</button>`).join('')}</div></div>
      <div class="bp-intent-group"><div class="lbl">声音设置</div><div class="bp-intent-row">${auds.map(([v, l]) => `<button type="button" class="bp-pill-btn ${(st.audioMode || 'generate') === v ? 'active' : ''}" onclick="pwBegSetField('video','audio','${v}')">${l}</button>`).join('')}</div></div>
    </div>`;
  }
  if (t === 'swap') {
    const aspects = [['auto', '🔄 跟随原视频'], ['9:16', '📱 竖屏 9:16'], ['16:9', '🖥️ 横屏 16:9']];
    const durs = [['preview_5s', '⚡ 先试 5 秒（推荐）'], ['full', '🎞️ 完整原视频']];
    return `<div class="card stack" style="gap:12px;">
      <div class="step-hd" style="margin-bottom:0;"><div class="step-t"><span class="step-n">${stepCount}</span>画幅与换人时长</div><span class="sub">点下方即可生成</span></div>
      ${sumBar}
      <div class="bp-intent-group"><div class="lbl">输出方向</div><div class="bp-intent-row">${aspects.map(([v, l]) => `<button type="button" class="bp-pill-btn ${(st.aspect || 'auto') === v ? 'active' : ''}" onclick="pwBegSetField('swap','aspect','${v}')">${l}</button>`).join('')}</div></div>
      <div class="bp-intent-group"><div class="lbl">换人长度</div><div class="bp-intent-row">${durs.map(([v, l]) => `<button type="button" class="bp-pill-btn ${(st.durMode || 'preview_5s') === v ? 'active' : ''}" onclick="pwBegSetField('swap','dur','${v}')">${l}</button>`).join('')}</div></div>
    </div>`;
  }
  const aspects = [['9:16', '📱 竖屏 9:16'], ['3:4', '🖼️ 写真 3:4'], ['16:9', '🖥️ 横屏 16:9'], ['1:1', '⬜ 方形 1:1']];
  return `<div class="card stack" style="gap:12px;">
    <div class="step-hd" style="margin-bottom:0;"><div class="step-t"><span class="step-n">${stepCount}</span>构图画幅</div><span class="sub">点下方即可生成</span></div>
    ${sumBar}
    <div class="bp-intent-group"><div class="lbl">画面方向</div><div class="bp-intent-row">${aspects.map(([v, l]) => `<button type="button" class="bp-pill-btn ${(st.aspect || '9:16') === v ? 'active' : ''}" onclick="pwBegSetField('image','aspect','${v}')">${l}</button>`).join('')}</div></div>
  </div>`;
}

export function pwToggleBegPicker(t) { pwWizBackToChoose(t || store.task); }

export function pwWizGo(t, stepKey) {
  const tk = t || store.task || 'video';
  if (!['video', 'swap', 'image'].includes(tk)) return;
  _pwState.begStep[tk] = stepKey || 'choose';
  if (stepKey !== 'prompt') _pwState.begOptMediaOpen[tk] = false;
  renderBeginnerPresetDocks();
  if (stepKey === 'finish') schedulePreview(true);
}

export function pwWizNext(t) {
  const tk = t || store.task || 'video';
  const steps = _pwWizStepsFor(tk);
  const idx = steps.findIndex(x => x.key === _pwState.begStep[tk]);
  if (idx >= 0 && idx + 1 < steps.length) pwWizGo(tk, steps[idx + 1].key);
}

export function pwWizPrev(t) {
  const tk = t || store.task || 'video';
  const steps = _pwWizStepsFor(tk);
  const idx = steps.findIndex(x => x.key === _pwState.begStep[tk]);
  if (idx > 0) pwWizGo(tk, steps[idx - 1].key);
  else pwWizGo(tk, 'choose');
}

export function pwWizBackToChoose(t) { pwWizGo(t || store.task, 'choose'); }

export function pwWizToggleOptMedia(t) {
  const tk = t || store.task || 'video';
  _pwState.begOptMediaOpen[tk] = !_pwState.begOptMediaOpen[tk];
  renderBeginnerPresetDocks();
}

export function pwBegSetField(t, field, val) {
  if (t === 'video') {
    if (field === 'aspect') syncVidField('aspect', val);
    else if (field === 'seconds') onVidDurPreset('b', String(val));
    else if (field === 'audio') syncVidField('audio', val);
  } else if (t === 'swap') {
    if (field === 'aspect') syncSwapField('aspect', val);
    else if (field === 'dur') syncSwapField('dur', val);
  } else if (t === 'image') {
    if (field === 'aspect') syncImgField('aspect', val);
  }
  renderBeginnerPresetDocks();
}

export function pwClearBeginnerPreset(t) {
  if (state[t]) state[t].activePreset = null;
  _pwState.begStep[t] = 'choose';
  _pwState.begOptMediaOpen[t] = false;
  renderBeginnerPresetDocks();
  schedulePreview(true);
  toast('已返回配置清单');
}

export function pwApplyPresetToBeginner(t, presetId) {
  const { builtins, customs } = _pwGetBeginnerCardsForTask(t);
  let target = customs.find(r => r.id === presetId);
  if (!target) {
    const card = builtins.find(c => c.id === presetId);
    if (card) {
      const compiled = _pwCompileToV2Payload(card.slots);
      target = { id: card.id, name: card.title, icon: card.icon, desc: card.desc, origin: 'builtin', chips: card.chips, ...compiled };
    }
  }
  if (!target) return;
  _pwHydrateFromRecipe(target);
  const compiled = _pwCompileToV2Payload();
  state[t].activePreset = { ...target, slots: compiled.slots, params: compiled.params, required_models: target.required_models || compiled.required_models };
  _pwState.begOptMediaOpen[t] = false;
  _pwState.begStep[t] = _pwPresetNeedsMedia(state[t].activePreset, t) ? 'media' : 'prompt';

  if (t === 'video') {
    const sub = compiled.slots.base.submode || 'standard';
    if (['standard', 'fl2va', 'multiref', 'inpaint', 'extend'].includes(sub)) setVidSubmode(sub);
    if (compiled.params.seconds) onVidDurPreset('b', String(compiled.params.seconds));
  } else if (t === 'swap' && compiled.params.swap_engine) {
    setSwapEngine(compiled.params.swap_engine, { preserveCkpt: true, preserveMp: true, silent: true });
  } else if (t === 'image') {
    setImgSubmode(compiled.slots.base.submode === 'inpaint' ? 'inpaint' : 'standard');
  }
  _pwSyncSettingsIfChanged(compiled.slots);
  renderBeginnerPresetDocks();
  schedulePreview(true);
  toast(`已选好方案：${target.name || target.title}`);
}

export function pwOnBegDockDragOver(ev) { ev.preventDefault(); ev.currentTarget?.classList?.add('is-dragover'); }
export function pwOnBegDockDragLeave(ev) { ev.currentTarget?.classList?.remove('is-dragover'); }
export function pwOnBegDockDrop(ev, t) {
  ev.preventDefault(); ev.currentTarget?.classList?.remove('is-dragover');
  const f = ev.dataTransfer?.files?.[0];
  if (f) { _pwState.importTargetTask = t; _pwReadAndImportFile(f, { applyToBeginner: true }); }
}

/* ================= LIVE HUD & WORKSHOP BOARD RENDERING ================= */

function _pwComputeResolutionChain() {
  const s = _pwState.slots;
  const t = s.base.target_task || 'video';
  const baseSz = t === 'image'
    ? (IMAGE_SIZES[`${s.base.aspect || '9:16'}|${String(s.base.mp || '4mp').toLowerCase()}`] || '1536x2720')
    : ((VIDEO_SIZES[String(s.base.mp || '0.98')] || VIDEO_SIZES['0.98'])[s.base.aspect || '16:9'] || '1312x736');
  const m = baseSz.match(/^(\d+)x(\d+)$/i);
  let w = m ? Number(m[1]) : 1312;
  let h = m ? Number(m[2]) : 736;
  const stages = [{ label: t === 'image' ? '基础生图' : '基础生成', size: `${w}×${h}`, isUp: false }];
  if (t !== 'image' && s.upscale.latent !== 'off') {
    const sc = Number(s.upscale.latent_scale) || 2.0;
    w = Math.round((w * sc) / 16) * 16; h = Math.round((h * sc) / 16) * 16;
    stages.push({ label: `潜空间二采 ${sc}×`, size: `${w}×${h}`, isUp: true });
  }
  if (s.upscale.pixel !== 'off') {
    const psc = s.upscale.pixel === 'relayvsr-x4' ? 4 : (Number(s.upscale.pixel_scale) || 2);
    w = Math.round(w * psc); h = Math.round(h * psc);
    stages.push({ label: `${s.upscale.pixel.startsWith('seedvr2') ? 'SeedVR2' : 'RelayVSR'} ${psc}×`, size: `${w}×${h}`, isUp: true });
  }
  return stages;
}

function _pwEstimateTimeText() {
  const s = _pwState.slots;
  const gpu = _pwDetectGpuTier();
  const mul = gpu.tier === 'blackwell_32g' ? 0.65 : (gpu.tier === 'high_24g' ? 0.9 : (gpu.tier === 'mid_16g' ? 1.35 : 2.1));
  if (s.base.target_task === 'image') {
    const base = Math.max(4, Math.round((Number(s.sampling.steps) || 6) * 1.4 * mul)) + (s.upscale.pixel !== 'off' ? (s.upscale.pixel.startsWith('seedvr2') ? 10 : 3) : 0);
    return `约 ${base}s – ${Math.round(base * 1.4)}s`;
  }
  const steps = s.sampling.knots ? Math.max(4, s.sampling.knots.split(',').length - 1) : (Number(s.sampling.steps) || 6);
  const secF = Math.max(0.6, (Number(s.base.seconds) || 5) / 5);
  const mpF = Number(s.base.mp || 0.98) <= 0.55 ? 0.62 : (Number(s.base.mp || 0.98) >= 1.4 ? 1.55 : 1.0);
  let est = steps * 2.6 * secF * mpF * mul * (s.sampling.dwd_adapter === 'auto_pih3' ? 0.6 : 1.0);
  if (s.upscale.latent !== 'off') est += 14 * secF * mul;
  if (s.upscale.pixel !== 'off') est += (s.upscale.pixel.startsWith('seedvr2') ? 22 : 5) * secF;
  const lo = Math.max(6, Math.round(est * 0.85));
  const hi = Math.max(lo + 4, Math.round(est * 1.25));
  return hi >= 120 ? `约 ${(lo / 60).toFixed(1)} – ${(hi / 60).toFixed(1)} 分钟` : `约 ${lo}s – ${hi}s`;
}

function _pwScheduleLiveHudPreview(immediate = false) {
  if (!_pwState.open) return;
  clearTimeout(_pwState.previewTimer);
  _pwState.previewTimer = setTimeout(() => { _pwRunLiveHudPreview(); }, immediate ? 10 : 180);
}

async function _pwRunLiveHudPreview() {
  if (!_pwState.open || !_pwGetStatus()) return;
  const seq = ++_pwState.previewSeq;
  const compiled = _pwCompileToV2Payload();
  const t = compiled.target_task;
  const p = { ...compiled.params };
  if (t === 'video') {
    p.prompt = p.prompt || 'Cinematic scene preview';
    if (p.video_submode === 'fl2va') p.first_frame = '<first_frame>';
    if (p.video_submode === 'inpaint') { p.canvas_path = '<canvas>'; p.mask_path = '<mask>'; }
    if (p.video_submode === 'extend') p.extend_clip = '<extend_clip>';
  } else if (t === 'swap') { p.guide_video = '<guide_video>'; p.role_image = '<role_image>'; }
  else { p.prompt = p.prompt || 'Editorial portrait preview'; }
  _pwState.previewLoading = true;
  _pwUpdateHudDom();
  try {
    _pwState.previewAbort?.abort?.();
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    _pwState.previewAbort = ctrl;
    const resp = await fetch('/api/preview-cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task: t, mode: 'pro', params: p }), ...(ctrl ? { signal: ctrl.signal } : {}) });
    const plan = await resp.json();
    if (seq !== _pwState.previewSeq) return;
    _pwState.previewPlan = plan;
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  } finally {
    if (seq === _pwState.previewSeq) { _pwState.previewLoading = false; _pwUpdateHudDom(); }
  }
}

function _pwRenderEnergyConduits() {
  const mounted = _PW_SLOTS_META.map(m => _pwIsSlotMounted(m.key));
  const xs = [10, 30, 50, 70, 90];
  let lines = '';
  for (let i = 0; i < xs.length - 1; i++) {
    lines += `<line x1="${xs[i]}%" y1="18" x2="${xs[i + 1]}%" y2="18" class="pw-conduit-base" />`;
    if (mounted[i] && mounted[i + 1]) lines += `<line x1="${xs[i]}%" y1="18" x2="${xs[i + 1]}%" y2="18" class="pw-conduit-pulse" stroke="url(#pwGrad${i})" />`;
    else if (mounted[i]) {
      let nxt = i + 2;
      while (nxt < xs.length && !mounted[nxt]) nxt++;
      if (nxt < xs.length) lines += `<line x1="${xs[i]}%" y1="18" x2="${xs[nxt]}%" y2="18" class="pw-conduit-pulse" stroke="url(#pwGrad${i})" opacity="0.72" />`;
    }
  }
  return `<svg class="pw-conduit-svg" viewBox="0 0 1000 36" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="pwGrad0" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#3B82F6"/><stop offset="100%" stop-color="#06B6D4"/></linearGradient><linearGradient id="pwGrad1" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#06B6D4"/><stop offset="100%" stop-color="#8B5CF6"/></linearGradient><linearGradient id="pwGrad2" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#8B5CF6"/><stop offset="100%" stop-color="#10B981"/></linearGradient><linearGradient id="pwGrad3" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#10B981"/><stop offset="100%" stop-color="#F59E0B"/></linearGradient></defs>${lines}</svg>`;
}

function _pwRenderPartsBin() {
  const sel = _pwState.selectedSlot;
  const s = _pwState.slots;
  const t = s.base.target_task || 'video';
  const m = _pwGetStatus()?.models || {};
  const dits = m.available_dit || [];
  const loras = (m.available_loras || []).filter(l => l.role !== 'codecopsd' && l.role !== 'dwd_adapter');

  if (sel === 'base') {
    const modeCards = t === 'video'
      ? [['fl2va', '首尾帧 / 电影控制 (FL2VA)', '最稳的电影级视频生成，适合 CZX 15步与 LightX2V 8步。', '主力'], ['standard', '文生 / 单图生视频', '输入提示词或单张参考图快速出片，自动选底座。', '通用'], ['multiref', '多图人物锁脸 (Ref2VA)', '最多挂多张角色/场景图，短剧连贯锁脸必备。', '锁脸']]
      : (t === 'image'
        ? [['standard', '原生 H3-Image 超清生图', '6步原生出 2K–5K 大图，支持多图参考与色彩匹配。', '4MP+'], ['inpaint', '局部重绘 / 修图模式', '涂抹遮罩定点替换物体、服装或修复手脸细节。', '重绘']]
        : [['ref2va', 'Ref2VA 经典换人', '支持多图参考、遮罩与加速 LoRA，长相还原度高。', '经典'], ['viggle_swap', 'Viggle 6步换人', '原生 6 步角色替换引擎，动作贴合度极佳。', '6步'], ['viggle_edit', 'Viggle 视频编辑', '用文字 + 关键帧锚点直接改服装、场景与元素。', '编辑']]);
    const filteredDits = t === 'image' ? dits.filter(d => d.role !== 'remake_swap' && d.role !== 'remake_edit') : (t === 'swap' ? dits.filter(d => d.role !== 'image') : dits.filter(d => d.role !== 'image' && d.role !== 'remake_swap' && d.role !== 'remake_edit'));
    const mpPairs = t === 'image' ? ['1mp', '2mp', '4mp', '6mp', '8mp', '12mp', '16mp'].map(v => [v, v.toUpperCase()]) : [['0.4', '0.4MP 极速'], ['0.5', '0.5MP 电影省显存'], ['0.7', '0.7MP 均衡'], ['0.98', '0.98MP 高清主力'], ['1.5', '1.5MP 高阶'], ['2.0', '2.0MP 旗舰']];
    return `<div class="pw-parts-grid">${modeCards.map(([val, name, desc, tag]) => {
      const on = s.base.submode === val;
      return `<div class="pw-part-card ${on ? 'is-mounted' : ''}" draggable="true" ondragstart="pwOnPartDragStart(event,'base','${esc(val)}')" onclick="pwMountPart('base','${esc(val)}')"><div class="pw-part-hd"><span class="pw-part-name">${esc(name)}</span><span class="pw-part-pill">${on ? '✓ 已装上' : esc(tag)}</span></div><div class="pw-part-desc">${esc(desc)}</div><div class="pw-part-foot"><span>拖入槽 ① 或单击切换</span><span>电光蓝槽</span></div></div>`;
    }).join('')}</div><div class="pw-knobs-box"><div class="pw-knobs-grid">
      ${_pwField('DiT 主模型权重', `<select onchange="pwUpdateField('base','checkpoint',this.value)"><option value="auto"${s.base.checkpoint === 'auto' ? ' selected' : ''}>自动选择最佳已装底座</option>${filteredDits.map(d => `<option value="${esc(d.filename)}"${s.base.checkpoint === d.filename ? ' selected' : ''} data-i18n-skip>${esc(d.filename)} (${esc(String(d.precision || '').toUpperCase())})</option>`).join('')}</select>`)}
      ${_pwField('量化精度', `<select onchange="pwUpdateField('base','dit_quant',this.value)">${_pwOpts([['auto', '自动 (50系优先 NVFP4)'], ['nvfp4', 'NVFP4 (50系满血)'], ['w4a8', 'W4A8 / INT4 (省显存)'], ['int8', 'INT8 (高兼容)'], ['bf16', 'BF16 原精度']], s.base.dit_quant)}</select>`)}
      ${_pwField('画幅比例', `<select onchange="pwUpdateField('base','aspect',this.value)">${_pwOpts(['16:9', '9:16', '21:9', '4:3', '3:4', '1:1'].map(a => [a, a]), s.base.aspect)}</select>`)}
      ${_pwField('基础分辨率档位', `<select onchange="pwUpdateField('base','mp',this.value)">${_pwOpts(mpPairs, String(s.base.mp).toLowerCase())}</select>`)}
      ${t !== 'image' ? _pwField(`<span>视频时长</span><span class="mono">${esc(s.base.seconds)} 秒</span>`, `<select onchange="pwUpdateField('base','seconds',Number(this.value))">${_pwOpts([3, 5, 10, 15, 20, 30].map(v => [v, v + ' 秒']), s.base.seconds)}</select>`) : ''}
    </div></div>`;
  }

  if (sel === 'sampling') {
    if (t === 'image') {
      return `<div class="pw-parts-grid">
        <div class="pw-part-card ${Number(s.sampling.steps) <= 8 ? 'is-mounted' : ''}" onclick="pwUpdateField('sampling','steps',6)"><div class="pw-part-hd"><span class="pw-part-name">H3-Image 6步官方 PDD</span><span class="pw-part-pill">✓ 推荐</span></div><div class="pw-part-desc">原生 6 步蒸馏出图，兼顾锐度、皮肤纹理与中文文字排版。</div></div>
        <div class="pw-part-card ${Number(s.sampling.steps) >= 12 ? 'is-mounted' : ''}" onclick="pwUpdateField('sampling','steps',15)"><div class="pw-part-hd"><span class="pw-part-name">15步精绘模式</span><span class="pw-part-pill">细节加强</span></div><div class="pw-part-desc">拉高迭代步数，适合复杂构图与局部重绘精修。</div></div>
      </div><div class="pw-knobs-box"><div class="pw-knobs-grid">
        ${_pwField(`<span>采样步数</span><span class="mono">${esc(s.sampling.steps || 6)}</span>`, `<input type="range" min="4" max="28" step="1" value="${esc(s.sampling.steps || 6)}" oninput="pwUpdateField('sampling','steps',Number(this.value))" />`)}
        ${_pwField(`<span>CFG 引导强度</span><span class="mono">${esc(s.sampling.cfg ?? 1.0)}</span>`, `<input type="range" min="1" max="5" step="0.5" value="${esc(s.sampling.cfg ?? 1.0)}" oninput="pwUpdateField('sampling','cfg',Number(this.value))" />`)}
      </div></div>`;
    }
    return `<div class="pw-parts-grid">${_PW_SAMPLING_PRESETS.map(pr => {
      const on = s.sampling.preset === pr.id;
      return `<div class="pw-part-card ${on ? 'is-mounted' : ''}" draggable="true" ondragstart="pwOnPartDragStart(event,'sampling','${esc(pr.id)}')" onclick="pwMountPart('sampling','${esc(pr.id)}')"><div class="pw-part-hd"><span class="pw-part-name">${esc(pr.name)}</span><span class="pw-part-pill">${on ? '✓ 已装上' : esc(pr.badge)}</span></div><div class="pw-part-desc">${esc(pr.sub)}</div><div class="pw-part-foot"><span>自动对齐采样器/曲线/Spark</span><span>青碧槽</span></div></div>`;
    }).join('')}</div><div class="pw-knobs-box"><div class="pw-knobs-grid">
      ${_pwField('采样器', `<select onchange="pwUpdateField('sampling','sampler',this.value)">${_pwOpts(['auto', 'euler', 'lcm', 'res_2s', 'piflow'].map(v => [v, v]), s.sampling.sampler)}</select>`)}
      ${_pwField(`<span>步数 (0=跟曲线)</span><span class="mono">${esc(s.sampling.steps)}</span>`, `<input type="number" class="mono" min="0" max="50" value="${esc(s.sampling.steps)}" onchange="pwUpdateField('sampling','steps',Number(this.value))" />`)}
      ${_pwField(`<span>CFG</span><span class="mono">${esc(s.sampling.cfg)}</span>`, `<input type="number" class="mono" min="1" max="8" step="0.5" value="${esc(s.sampling.cfg)}" onchange="pwUpdateField('sampling','cfg',Number(this.value))" />`)}
      ${_pwField('Spark / Step Cache', `<select onchange="pwUpdateField('sampling','step_cache',this.value)">${_pwOpts([['off', '关闭缓存 (蒸馏/CZX推荐)'], ['tea', 'TeaCache 加速'], ['taylor', 'TaylorCache'], ['reuse', 'Reuse 复用']], s.sampling.step_cache)}</select>`)}
      ${_pwField('频谱增强 Spectral', `<select onchange="pwUpdateField('sampling','spectral',this.value)">${_pwOpts([['off', '关闭 (默认)'], ['on', '开启 Spectral'], ['speed', 'Speed 极速模式']], s.sampling.spectral)}</select>`)}
      ${_pwField('自定义 Sigma 曲线 (Knots)', `<input type="text" class="mono" value="${esc(s.sampling.knots || '')}" placeholder="留空自动，或粘贴逗号曲线" onchange="pwUpdateField('sampling','knots',this.value)" />`)}
    </div></div>`;
  }

  if (sel === 'loras') {
    const locked = (t === 'swap' && (s.base.submode === 'viggle_swap' || s.base.submode === 'viggle_edit')) || s.sampling.dwd_adapter === 'auto_pih3';
    const quickLoras = [['none', '卸下主 LoRA（原生直出）', 'CZX 15步 / 原生 25步推荐不挂加速 LoRA。', '清空'], ['auto_lightx2v', 'LightX2V 8步加速 LoRA', '官方 FL2VA 主力加速，大动态镜头最稳。', '8步'], ['auto_anyflow2', 'AnyFlow 2.0 4步 LoRA', '4–6 步极速连续轨，支持 Ref2VA 与 T2VA。', '4步'], ['auto_pika', 'Pika Flex 6步蒸馏 LoRA', '日常抽卡与图生视频最常用的 6 步加速。', '6步']];
    return `<div class="pw-parts-grid">${quickLoras.map(([val, name, desc, tag]) => {
      const on = s.loras.primary === val;
      return `<div class="pw-part-card ${on ? 'is-mounted' : ''} ${locked && val !== 'none' ? 'is-disabled' : ''}" draggable="${locked ? 'false' : 'true'}" ondragstart="pwOnPartDragStart(event,'loras','${esc(val)}')" onclick="${locked && val !== 'none' ? `toast('当前流派/底座已锁定禁用外挂 LoRA')` : `pwMountPart('loras','${esc(val)}')`}"><div class="pw-part-hd"><span class="pw-part-name">${esc(name)}</span><span class="pw-part-pill">${on ? '✓ 当前' : esc(tag)}</span></div><div class="pw-part-desc">${esc(desc)}</div></div>`;
    }).join('')}</div><div class="pw-knobs-box"><div class="pw-knobs-grid">
      ${_pwField('指定本机主 LoRA 文件', `<select ${locked ? 'disabled' : ''} onchange="pwUpdateField('loras','primary',this.value)">${_pwOpts([['none', '不使用主 LoRA'], ['auto_lightx2v', '自动：LightX2V 8步'], ['auto_anyflow2', '自动：AnyFlow2 4步'], ['auto_pika', '自动：Pika 6步']], s.loras.primary)}${loras.map(l => `<option value="${esc(l.filename)}"${s.loras.primary === l.filename ? ' selected' : ''} data-i18n-skip>${esc(l.filename)} (${l.size_gb}G)</option>`).join('')}</select>`)}
      ${_pwField(`<span>主 LoRA 强度</span><span class="mono">${esc(Number(s.loras.primary_strength ?? 1.0).toFixed(2))}</span>`, `<input type="range" min="0" max="2" step="0.05" value="${esc(s.loras.primary_strength ?? 1.0)}" ${locked ? 'disabled' : ''} oninput="pwUpdateField('loras','primary_strength',Number(this.value))" />`)}
      ${_pwField('副 LoRA（风格/画风叠挂）', `<select ${locked ? 'disabled' : ''} onchange="pwUpdateField('loras','secondary',this.value)"><option value=""${!s.loras.secondary ? ' selected' : ''}>不挂载副 LoRA</option>${loras.map(l => `<option value="${esc(l.filename)}"${s.loras.secondary === l.filename ? ' selected' : ''} data-i18n-skip>${esc(l.filename)} (${l.size_gb}G)</option>`).join('')}</select>`)}
      ${_pwField(`<span>副 LoRA 强度</span><span class="mono">${esc(Number(s.loras.secondary_strength ?? 0.8).toFixed(2))}</span>`, `<input type="range" min="0" max="2" step="0.05" value="${esc(s.loras.secondary_strength ?? 0.8)}" ${locked ? 'disabled' : ''} oninput="pwUpdateField('loras','secondary_strength',Number(this.value))" />`)}
    </div><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;"><span class="pw-sec-hint">额外叠挂 LoRA：当前 ${(s.loras.extra || []).length} 个</span><button type="button" class="btn btn-sm" ${locked ? 'disabled' : ''} onclick="pwAddExtraLora()">+ 叠挂一个额外 LoRA</button></div>
    ${(s.loras.extra || []).map((ex, idx) => `<div style="display:flex;gap:8px;align-items:center;"><select style="flex:1;min-width:0;padding:5px 8px;border-radius:8px;border:1px solid var(--line);background:var(--surface);" onchange="pwUpdateExtraLora(${idx},'file',this.value)"><option value="">选择风格 LoRA...</option>${loras.map(l => `<option value="${esc(l.filename)}"${ex.file === l.filename ? ' selected' : ''} data-i18n-skip>${esc(l.filename)}</option>`).join('')}</select><input type="number" class="mono" step="0.1" min="0" max="2" value="${esc(ex.strength ?? 0.8)}" style="width:68px;padding:5px 6px;border-radius:8px;border:1px solid var(--line);background:var(--surface);" onchange="pwUpdateExtraLora(${idx},'strength',Number(this.value))" /><button type="button" class="pw-icon-btn danger" onclick="pwRemoveExtraLora(${idx})">移除</button></div>`).join('')}</div>`;
  }

  if (sel === 'upscale') {
    const cards = [
      ...(t === 'image' ? [] : [['latent', '3d_conv_v1', '潜空间二采 · 3D-Conv v1', '原生自然质感潜空间放大，动态连贯最稳健。', 'latent_upscaler_3d_conv'], ['latent', 'lms_v01', '潜空间二采 · LMS v0.1', '锐度微调增强版，轮廓与纹理更犀利。', 'latent_upscaler_lms_v01']]),
      ['pixel', 'relayvsr', 'RelayVSR ×2 极速超分', '约 3 秒出片，几乎不吃额外显存，日常放大首推。', 'relayvsr_x2_dit'],
      ['pixel', 'relayvsr-x4', 'RelayVSR ×4 四倍超分', '一步拉到 4K 级画质，适合 0.5MP 低分起跳。', 'relayvsr_x4_dit'],
      ['pixel', 'seedvr2-3b', 'SeedVR2 3B 质感超分', '人物皮肤毛发与时序一致性强，兼顾速度。', 'seedvr2_3b_dit'],
      ['pixel', 'seedvr2-7b', 'SeedVR2 7B Sharp 旗舰', '电影级极限锐度超分（大显存或开启 tile 512）。', 'seedvr2_7b_sharp_dit'],
    ];
    return `<div class="pw-parts-grid">${cards.map(([kind, val, name, desc, pkg]) => {
      const on = kind === 'latent' ? s.upscale.latent === val : s.upscale.pixel === val;
      const inst = _pwCatalogInstalled(pkg);
      const payload = `${kind}:${val}`;
      return `<div class="pw-part-card ${on ? 'is-mounted' : ''}" draggable="true" ondragstart="pwOnPartDragStart(event,'upscale','${esc(payload)}')" onclick="pwMountPart('upscale','${esc(payload)}')"><div class="pw-part-hd"><span class="pw-part-name">${esc(name)}</span><span class="pw-part-pill ${!on && inst === false ? 'miss' : ''}">${on ? '✓ 已挂载 (点卸下)' : (inst === false ? '未下载' : '点击装上')}</span></div><div class="pw-part-desc">${esc(desc)}</div></div>`;
    }).join('')}</div><div class="pw-knobs-box"><div class="pw-knobs-grid">
      ${t !== 'image' && s.upscale.latent !== 'off' ? `
        ${_pwField('潜空间二采倍率', `<select onchange="pwUpdateField('upscale','latent_scale',Number(this.value))">${_pwOpts([[1.25, '1.25×'], [1.5, '1.5×'], [2.0, '2.0×']], s.upscale.latent_scale)}</select>`)}
        ${_pwField('二采策略模式', `<select onchange="pwUpdateField('upscale','latent_mode',this.value)">${_pwOpts([['split', 'Split 分段精修 (推荐)'], ['refine', 'Refine 完整二采'], ['upscale_only', '仅放大不重绘']], s.upscale.latent_mode)}</select>`)}
        ${_pwField(`<span>二采重绘幅度</span><span class="mono">${esc(Number(s.upscale.latent_denoise ?? 0.45).toFixed(2))}</span>`, `<input type="range" min="0.1" max="0.9" step="0.05" value="${esc(s.upscale.latent_denoise ?? 0.45)}" oninput="pwUpdateField('upscale','latent_denoise',Number(this.value))" />`)}
      ` : ''}
      ${s.upscale.pixel !== 'off' ? `
        ${_pwField(`<span>超分锐度 detail</span><span class="mono">${esc(Number(s.upscale.pixel_detail ?? 1.0).toFixed(2))}</span>`, `<input type="range" min="0" max="1" step="0.05" value="${esc(s.upscale.pixel_detail ?? 1.0)}" oninput="pwUpdateField('upscale','pixel_detail',Number(this.value))" />`)}
        ${_pwField('色彩修正', `<select onchange="pwUpdateField('upscale','pixel_color_fix',this.value)">${_pwOpts([['lab', 'LAB 自然肤色 (默认)'], ['wavelet', 'Wavelet 小波'], ['adain', 'AdaIN'], ['off', '关闭']], s.upscale.pixel_color_fix)}</select>`)}
        ${_pwField('防爆分块 Tile', `<select onchange="pwUpdateField('upscale','pixel_tile',Number(this.value))">${_pwOpts([[0, '0 · 自动整帧 (大显存最快)'], [512, '512px · 8-12G 防爆推荐'], [768, '768px · 16G 均衡']], s.upscale.pixel_tile || 0)}</select>`)}
      ` : ''}
      ${s.upscale.latent === 'off' && s.upscale.pixel === 'off' ? '<div class="pw-sec-hint">点选或拖拽上方任意画质放大模块到槽 ④ 后，这里会展开倍率、锐度和防爆分块精细滑条。</div>' : ''}
    </div></div>`;
  }

  return `<div class="pw-parts-grid">
    <div class="pw-part-card ${s.hardware.vram_policy === 'auto' ? 'is-mounted' : ''}" draggable="true" ondragstart="pwOnPartDragStart(event,'hardware','auto')" onclick="pwMountPart('hardware','auto')"><div class="pw-part-hd"><span class="pw-part-name">智能显存自适应</span><span class="pw-part-pill">${s.hardware.vram_policy === 'auto' ? '✓ 已启用' : '默认'}</span></div><div class="pw-part-desc">按本机实测显存自动分配预算，5090 满血常驻，小卡自动流式。</div></div>
    <div class="pw-part-card ${s.hardware.vram_policy === 'low_vram' ? 'is-mounted' : ''}" draggable="true" ondragstart="pwOnPartDragStart(event,'hardware','low_vram')" onclick="pwMountPart('hardware','low_vram')"><div class="pw-part-hd"><span class="pw-part-name">🛡️ 8G–12G 强力防爆</span><span class="pw-part-pill">${s.hardware.vram_policy === 'low_vram' ? '✓ 已启用' : '防爆'}</span></div><div class="pw-part-desc">开启低显存流式加载 + Refiner 卸载至内存 (Host)，不爆显存。</div></div>
    ${t !== 'image' ? `<div class="pw-part-card ${s.hardware.video_codec === 'h264_nvenc' ? 'is-mounted' : ''}" draggable="true" ondragstart="pwOnPartDragStart(event,'hardware','nvenc')" onclick="pwMountPart('hardware','nvenc')"><div class="pw-part-hd"><span class="pw-part-name">⚡ NVENC 显卡硬件压片</span><span class="pw-part-pill">${s.hardware.video_codec === 'h264_nvenc' ? '✓ 已启用' : '30/40/50系'}</span></div><div class="pw-part-desc">用 NVIDIA 硬件编码器秒速封装 MP4，不卡 CPU。</div></div>` : ''}
    <div class="pw-part-card ${s.hardware.metadata_mode === 'sidecar' ? 'is-mounted' : ''}" draggable="true" ondragstart="pwOnPartDragStart(event,'hardware','sidecar')" onclick="pwMountPart('hardware','sidecar')"><div class="pw-part-hd"><span class="pw-part-name">📄 Sidecar 防超长词崩溃</span><span class="pw-part-pill">${s.hardware.metadata_mode === 'sidecar' ? '✓ 已启用' : '防WinError206'}</span></div><div class="pw-part-desc">超长分镜提示词单独落盘 .json，避免 Windows 命令行过长报错。</div></div>
  </div><div class="pw-knobs-box"><div class="pw-knobs-grid">
    ${_pwField('显存驻留策略', `<select onchange="pwUpdateField('hardware','vram_policy',this.value)">${_pwOpts([['auto', '自动智能'], ['low_vram', 'low_vram (8-12G 防爆)'], ['quality', 'quality (画质优先)'], ['speed', 'speed (大显存极速)']], s.hardware.vram_policy)}</select>`)}
    ${_pwField('Refiner / 二采驻留', `<select onchange="pwUpdateField('hardware','refiner_residency',this.value)">${_pwOpts([['auto', 'auto (自动常驻)'], ['host', 'host (卸载内存省显存)']], s.hardware.refiner_residency)}</select>`)}
    ${t !== 'image' ? `${_pwField('视频编码器', `<select onchange="pwUpdateField('hardware','video_codec',this.value)">${_pwOpts([['auto', 'auto (自动择优)'], ['h264_nvenc', 'h264_nvenc (显卡硬编)'], ['libx264', 'libx264 (通用 CPU 兜底)']], s.hardware.video_codec)}</select>`)}
      ${_pwField('原生音轨开关', `<select onchange="pwUpdateField('hardware','audio_mode',this.value)">${_pwOpts([['generate', '原生 32kHz 有声直出'], ['forced', '继承参考视频原声'], ['none', '关闭音轨 (--no-audio 省显存)']], s.hardware.audio_mode)}</select>`)}` : ''}
    ${_pwField('元数据落盘方式', `<select onchange="pwUpdateField('hardware','metadata_mode',this.value)">${_pwOpts([['embed', 'embed (内嵌进成品)'], ['sidecar', 'sidecar (防 WinError 206)'], ['none', 'none (不写元数据)']], s.hardware.metadata_mode)}</select>`)}
  </div></div>`;
}

function _pwRenderHudInner() {
  const stages = _pwComputeResolutionChain();
  const plan = _pwState.previewPlan;
  const vp = plan?.vram_plan || {};
  const conflicts = plan?.conflicts || [];
  const level = vp.level === 'err' ? 'err' : (vp.level === 'warn' ? 'warn' : 'ok');
  const pct = level === 'err' ? 96 : (level === 'warn' ? 76 : 42);
  const vramMsg = _pwState.previewLoading ? '正在联动后端诊断显存与参数冲突...' : (vp.summary || '显存安全线正常，可放心直出');
  return `
    <div class="pw-sec-hd"><span class="pw-sec-title">📊 实时算力与画质仪表盘 (Live HUD)</span><span class="pw-sec-hint">实时联动后端防呆引擎</span></div>
    <div class="pw-hud-block">
      <div class="pw-hud-k"><span>① 分辨率进化链</span><span class="mono">${stages.length} 段流水线</span></div>
      <div class="pw-res-chain">${stages.map((st, idx) => `${idx > 0 ? '<span class="pw-res-arrow">➔</span>' : ''}<div class="pw-res-node ${st.isUp ? 'stage-up' : ''}"><b class="mono">${esc(st.size)}</b><span>${esc(st.label)}</span></div>`).join('')}</div>
    </div>
    <div class="pw-hud-block">
      <div class="pw-hud-k"><span>② 本机显存安全水位</span><span class="mono">${level === 'err' ? '超载预警' : (level === 'warn' ? '流式防爆保护' : '安全绿色')}</span></div>
      <div class="pw-vram-track"><div class="pw-vram-fill ${level === 'ok' ? '' : level}" style="width:${pct}%"></div></div>
      <div class="pw-vram-msg ${level === 'ok' ? '' : level}">${esc(vramMsg)}</div>
      ${vp.active_policy_summary ? `<div class="pw-vram-policy mono">${esc(vp.active_policy_summary)}</div>` : ''}
      ${conflicts.length ? `<div class="pw-hud-conflicts">${conflicts.slice(0, 3).map((c, idx) => `<div class="pw-hud-citem ${c.severity === 'error' ? 'err' : ''}"><span>${c.severity === 'error' ? '⛔' : '⚠'} ${esc(c.message)}</span>${c.fix_label && c.fix_patch ? `<button type="button" class="btn btn-sm" onclick="pwApplyPreviewFix(${idx})">${esc(c.fix_label)}</button>` : ''}</div>`).join('')}</div>` : ''}
    </div>
    <div class="pw-hud-block">
      <div class="pw-eta-row"><span class="pw-hud-k">③ 预计单条耗时参考</span><span class="pw-eta-val mono">${esc(_pwEstimateTimeText())}</span></div>
      <div class="pw-sec-hint">按当前显卡档位、步数、画幅与放大链路估算，实际速度随提示词长度与系统负载浮动。</div>
    </div>
    <div class="pw-hud-actions">
      <button type="button" class="pw-btn-apply" onclick="pwApplyAndGo()">⚡ 套用配置并去生成</button>
      <div class="pw-hud-sub-actions">
        <button type="button" class="btn" onclick="pwOpenSaveModal()">💾 保存到我的配置</button>
        <button type="button" class="btn" onclick="pwExportCurrentJson()">📤 导出分享卡 (.json)</button>
      </div>
    </div>`;
}

function _pwUpdateHudDom() { const hud = document.getElementById('pwHudCard'); if (hud) hud.innerHTML = _pwRenderHudInner(); }

export function renderPresetWorkshop() {
  _pwEnsureGlobalModals();
  const root = document.getElementById('presetWorkshopView');
  if (!root) return;
  _pwEnforceFoolproofing();
  const gpu = _pwDetectGpuTier();
  const s = _pwState.slots;
  const t = s.base.target_task || 'video';
  const customs = _pwGetRecipes().filter(r => !r.builtin);
  const defId = _pwGetStorage(_PW_DEFAULT_RECIPE_KEY) || '';
  const selMeta = _PW_SLOTS_META.find(m => m.key === _pwState.selectedSlot) || _PW_SLOTS_META[0];
  const bonusCnt = (s.bonus.controlnet && s.bonus.controlnet !== 'off' ? 1 : 0) + (s.bonus.refmod ? 1 : 0) + (s.bonus.inpaint ? 1 : 0) + (s.bonus.extend ? 1 : 0);

  root.innerHTML = `
    <section class="pw-header-bar">
      <div class="pw-head-l">
        <div class="pw-title-badge" data-i18n-skip>⚡</div>
        <div>
          <div class="pw-head-title">Tela Studio 配置工坊</div>
          <div class="pw-head-sub">小白点大卡 3 秒装好整条流水线 · 老手点/拖 5 大插槽精准控画质，一套配置全平台通用</div>
        </div>
        <div class="pw-gpu-pill" title="${esc(gpu.shortHint)}"><span>🩺 显卡体检：</span><span class="pw-gpu-tier">${esc(gpu.badge)}</span></div>
      </div>
      <div class="pw-head-r">
        <button type="button" class="pw-btn-eiga" onclick="pwHandoffToEiga()">🎬 用此配置去 Eiga · 一幕 拍整部短片</button>
        <button type="button" class="btn" onclick="closePresetWorkshop()">← 返回创作工作台</button>
      </div>
    </section>

    <section class="pw-top-grid">
      <div class="pw-panel-card">
        <div class="pw-sec-hd"><span class="pw-sec-title">🚀 新手一键场景大卡（点一张，自动填满 5 大插槽）</span><span class="pw-sec-hint">${esc(gpu.shortHint)}</span></div>
        <div class="pw-scene-grid">${_PW_SCENE_CARDS.map(card => {
          const isRec = card.tiers.includes(gpu.tier);
          const isAct = _pwState.activeSceneId === card.id;
          return `<button type="button" class="pw-scene-card ${isAct ? 'active' : ''} ${isRec ? 'is-gpu-rec' : ''}" onclick="pwSelectSceneCard('${esc(card.id)}')"><div class="pw-scene-top"><span class="pw-scene-name">${esc(card.icon)} ${esc(card.title)}</span>${isRec ? '<span class="pw-gpu-rec-badge">★ 你的显卡首选推荐</span>' : ''}</div><div class="pw-scene-desc">${esc(card.desc)}</div><div class="pw-scene-meta">${card.chips.map(ch => `<span class="pw-chip">${esc(ch)}</span>`).join('')}</div></button>`;
        }).join('')}</div>
      </div>

      <div class="pw-panel-card">
        <div class="pw-sec-hd"><span class="pw-sec-title">📁 我的配置夹 (${customs.length})</span><button type="button" class="btn btn-sm btn-blue" onclick="pwOpenSaveModal()">+ 存为新配置</button></div>
        <div class="pw-folder-list">${customs.length ? customs.map(r => {
          const isDef = defId === r.id;
          const om = _pwOriginMeta(r);
          const tags = Array.isArray(r.scene_tags) && r.scene_tags.length ? r.scene_tags.join(' · ') : (r.desc || '自定义全链路配置');
          return `<div class="pw-saved-item ${_pwState.activeSavedId === r.id ? 'active' : ''}"><div class="pw-saved-main" onclick="pwLoadSavedRecipe('${esc(r.id)}')"><div class="pw-saved-title"><span>${isDef ? '★ ' : ''}${esc(r.name)}</span><span class="bp-source-badge ${om.cls}">${esc(om.label)}</span></div><div class="pw-saved-sub">${esc(r.author ? `${r.author} · ${tags}` : tags)}</div></div><div class="pw-saved-ops"><button type="button" class="pw-icon-btn ${isDef ? 'is-def' : ''}" title="设为启动默认配置" onclick="pwToggleDefaultRecipe('${esc(r.id)}')">${isDef ? '★默认' : '设默认'}</button><button type="button" class="pw-icon-btn" title="重命名与备注" onclick="pwOpenSaveModal('${esc(r.id)}')">编辑</button><button type="button" class="pw-icon-btn" title="导出分享给粉丝" onclick="pwExportRecipeById('${esc(r.id)}')">导出</button><button type="button" class="pw-icon-btn" title="带此配置去 Eiga 拍短片" onclick="pwHandoffToEiga('${esc(r.id)}')">Eiga</button><button type="button" class="pw-icon-btn danger" title="删除此配置" onclick="pwDeleteSavedRecipe('${esc(r.id)}')">删</button></div></div>`;
        }).join('') : '<div class="pw-folder-empty">还没有保存过自定义配置。<br/>调好下面插槽后点「保存到我的配置」，或从专业模式点「打包存为配置」，也可直接拖入 <b>.tela-preset.json</b> / ComfyUI JSON。</div>'}</div>
        <div class="pw-import-drop" id="pwImportDrop" ondragover="pwOnImportDragOver(event)" ondragleave="pwOnImportDragLeave(event)" ondrop="pwOnImportDrop(event)" onclick="pwOpenUniversalImporter('${t}')"><span>📥 拖入或粘贴 <b>.tela-preset.json</b> / <b>ComfyUI JSON</b> 一键导入</span><span class="btn btn-sm">打开导入器</span></div>
      </div>
    </section>

    <section class="pw-board-shell">
      <div class="pw-board-hd">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div class="pw-task-seg" role="tablist" aria-label="流水线类型">
            <button type="button" class="pw-task-pill ${t === 'video' ? 'active' : ''}" onclick="pwSetTargetTask('video')">🎬 视频生成</button>
            <button type="button" class="pw-task-pill ${t === 'image' ? 'active' : ''}" onclick="pwSetTargetTask('image')">🖼️ 超清生图</button>
            <button type="button" class="pw-task-pill ${t === 'swap' ? 'active' : ''}" onclick="pwSetTargetTask('swap')">🎭 视频换人</button>
          </div>
          <div class="pw-board-legend">
            <span><i class="pw-leg-dot on"></i>彩色发光 = 已插好通电</span>
            <span><i class="pw-leg-dot off"></i>深凹虚线 = 空槽直跳过</span>
            <span><i class="pw-leg-dot warn"></i>琥珀提醒 = 缺权重/防呆保护</span>
          </div>
        </div>
        <button type="button" class="pw-bonus-toggle ${_pwState.bonusOpen ? 'open' : ''}" onclick="pwToggleBonusDock()"><span>${_pwState.bonusOpen ? '▾ 收起' : '+ Bonus 外挂扩展坞'}</span>${bonusCnt ? `<span class="pw-chip" style="background:#0284C7;border-color:#38BDF8;color:#fff;">已挂 ${bonusCnt}</span>` : ''}</button>
      </div>
      ${_pwState.guardNotices.length ? `<div class="pw-guard-banner"><span>🛡️ 防呆联动保护：</span><span>${esc(_pwState.guardNotices.join(' '))}</span></div>` : ''}
      <div class="pw-board-stage">
        ${_pwRenderEnergyConduits()}
        <div class="pw-slots-row">${_PW_SLOTS_META.map(meta => {
          const mounted = _pwIsSlotMounted(meta.key);
          const sum = _pwSlotSummary(meta.key);
          const miss = _pwCheckSlotMissing(meta.key);
          return `<div class="pw-slot ${mounted ? 'is-mounted' : 'is-empty'} ${_pwState.selectedSlot === meta.key ? 'is-selected' : ''} ${_pwState.snapSlot === meta.key ? 'is-snap' : ''}" data-slot="${esc(meta.key)}" onclick="pwSelectSlot('${esc(meta.key)}')" ondragover="pwOnSlotDragOver(event,'${esc(meta.key)}')" ondragleave="pwOnSlotDragLeave(event)" ondrop="pwOnSlotDrop(event,'${esc(meta.key)}')">
            <div class="pw-slot-hd"><span class="pw-slot-k"><span class="pw-led"></span>槽 ${esc(meta.num)} ${esc(meta.title)}</span><div style="display:flex;align-items:center;gap:4px;"><span class="pw-slot-state-tag">${mounted ? '已通电' : '空槽'}</span>${(!meta.required && mounted) ? `<button type="button" class="pw-slot-eject" title="拔下此模块" onclick="event.stopPropagation();pwEjectSlot('${esc(meta.key)}')">✕</button>` : ''}</div></div>
            <div class="pw-slot-main">${esc(sum.main)}</div>
            <div class="pw-slot-sub">${esc(sum.sub)}</div>
            ${sum.chips.length ? `<div class="pw-slot-chips">${sum.chips.map(c => `<span class="pw-slot-chip mono">${esc(c)}</span>`).join('')}</div>` : ''}
            ${miss ? `<button type="button" class="pw-miss-chip" onclick="event.stopPropagation();openModelsHighlight('${esc(miss.pkgId)}')">⚠ ${esc(miss.label)}</button>` : ''}
          </div>`;
        }).join('')}</div>
      </div>
      ${_pwState.bonusOpen ? `<div class="pw-bonus-drawer">
        <div class="pw-bonus-card ${s.bonus.controlnet && s.bonus.controlnet !== 'off' ? 'is-on' : ''}" onclick="pwToggleBonus('controlnet')"><div class="pw-bonus-card-hd"><span>🦴 ControlNet 骨骼/深度控动作</span><span>${s.bonus.controlnet && s.bonus.controlnet !== 'off' ? '✓ 已挂载' : '未挂'}</span></div><div class="pw-bonus-card-desc">挂上 Fun ControlNet-Union v2，用深度图或骨骼动画精准锁定动作构图。</div></div>
        <div class="pw-bonus-card ${s.bonus.refmod ? 'is-on' : ''}" onclick="pwToggleBonus('refmod')"><div class="pw-bonus-card-hd"><span>🎭 RefMod 参考图修饰</span><span>${s.bonus.refmod ? '✓ 已挂载' : '未挂'}</span></div><div class="pw-bonus-card-desc">启用固定角色/物体修饰锚点，让多镜头主体长相与道具高度一致。</div></div>
        <div class="pw-bonus-card ${s.bonus.inpaint ? 'is-on' : ''}" onclick="pwToggleBonus('inpaint')"><div class="pw-bonus-card-hd"><span>🖌️ 局部重绘 / 视频换人</span><span>${s.bonus.inpaint ? '✓ 已挂载' : '未挂'}</span></div><div class="pw-bonus-card-desc">一键切入遮罩局部重绘模式，定点修改画面人物服装或瑕疵区域。</div></div>
        <div class="pw-bonus-card ${s.bonus.extend ? 'is-on' : ''}" onclick="pwToggleBonus('extend')"><div class="pw-bonus-card-hd"><span>🎞️ 尾帧故事续拍 (Extend)</span><span>${s.bonus.extend ? '✓ 已挂载' : '未挂'}</span></div><div class="pw-bonus-card-desc">接续已有视频尾帧无缝延展剧情，把短镜头接成长故事片段。</div></div>
      </div>` : ''}
    </section>

    <section class="pw-bottom-zone">
      <div class="pw-panel-card">
        <div class="pw-sec-hd"><span class="pw-sec-title" style="color:${esc(selMeta.accent)};">🧩 当前正在定制：槽 ${esc(selMeta.num)} · ${esc(selMeta.title)}</span><span class="pw-sec-hint">支持往上拖入插槽，或直接单击卡片快速装卸</span></div>
        ${_pwRenderPartsBin()}
      </div>
      <div class="pw-panel-card pw-hud-card" id="pwHudCard">${_pwRenderHudInner()}</div>
    </section>`;
}

/* ================= NAVIGATION, PRO CAPTURE & UNIVERSAL IMPORTER ================= */

export function openPresetWorkshop(preferredTask = '') {
  _pwState.returnMode = store.mode === 'pro' ? 'pro' : 'beginner';
  _pwHydrateFromWorkspace(preferredTask || store.task);
  _pwState.open = true;
  document.getElementById('beginnerView')?.classList?.add('hidden');
  document.getElementById('proView')?.classList?.add('hidden');
  document.getElementById('presetWorkshopView')?.classList?.remove('hidden');
  document.getElementById('btnOpenWorkshop')?.classList?.add('active');
  renderPresetWorkshop();
  _pwScheduleLiveHudPreview(true);
  syncLayoutStickyOffsets();
  try { window.scrollTo?.({ top: 0, behavior: 'instant' }); } catch {}
}

export function closePresetWorkshop(opts = {}) {
  _pwState.open = false;
  document.getElementById('presetWorkshopView')?.classList?.add('hidden');
  document.getElementById('btnOpenWorkshop')?.classList?.remove('active');
  if (!opts.skipRestoreView) {
    document.getElementById('beginnerView')?.classList?.toggle('hidden', store.mode !== 'beginner');
    document.getElementById('proView')?.classList?.toggle('hidden', store.mode !== 'pro');
    renderBeginnerPresetDocks();
    syncLayoutStickyOffsets();
  }
}

export function togglePresetWorkshop() { _pwState.open ? closePresetWorkshop() : openPresetWorkshop(); }
export function pwSelectSlot(slotKey) { _pwState.selectedSlot = slotKey; renderPresetWorkshop(); }

export function pwSetTargetTask(nextTask) {
  if (!['video', 'image', 'swap'].includes(nextTask)) return;
  const s = _pwState.slots;
  s.base.target_task = nextTask;
  if (nextTask === 'image') { s.base.submode = 'standard'; s.base.aspect = '9:16'; s.base.mp = '4mp'; s.sampling.steps = 6; s.sampling.sampler = 'auto'; s.sampling.knots = ''; s.sampling.shift = ''; s.loras.primary = 'none'; }
  else if (nextTask === 'swap') { s.base.submode = 'ref2va'; s.base.aspect = '9:16'; s.base.mp = '0.98'; }
  else { s.base.submode = 'fl2va'; s.base.aspect = '16:9'; s.base.mp = '0.98'; }
  _pwState.activeSceneId = ''; _pwState.activeSavedId = '';
  renderPresetWorkshop(); _pwScheduleLiveHudPreview(true);
}

export function pwSelectSceneCard(cardId) {
  const card = _PW_SCENE_CARDS.find(c => c.id === cardId);
  if (!card) return;
  _pwState.activeSceneId = card.id; _pwState.activeSavedId = '';
  _pwState.slots = _pwClone(card.slots); _pwState.snapSlot = 'sampling';
  renderPresetWorkshop(); _pwScheduleLiveHudPreview(true);
  setTimeout(() => { _pwState.snapSlot = ''; }, 460);
  toast(`已装填场景大卡：${card.title}`);
}

export function pwMountPart(slotKey, value) {
  const s = _pwState.slots;
  _pwState.activeSceneId = ''; _pwState.activeSavedId = '';
  if (slotKey === 'base') {
    s.base.submode = value; s.base.prefer_role = value === 'multiref' ? 'ref2va' : (value === 'fl2va' ? 'fl2va' : 'auto_submode');
    s.bonus.inpaint = value === 'inpaint'; s.bonus.extend = value === 'extend';
  } else if (slotKey === 'sampling') {
    const pr = _PW_SAMPLING_PRESETS.find(p => p.id === value);
    if (pr) {
      Object.assign(s.sampling, { preset: pr.id, sampler: pr.sampler, steps: pr.steps, cfg: pr.cfg, shift: pr.shift, knots: pr.knots, dwd_adapter: pr.dwd, spark_mode: pr.spark_mode, spark_tau: pr.spark_tau, spark_warmup: pr.spark_warmup, spark_min_rows: pr.spark_min_rows, step_cache: pr.step_cache, window_mode: pr.window_mode });
      s.loras.primary = pr.lora; s.loras.primary_strength = 1.0;
    }
  } else if (slotKey === 'loras') {
    s.loras.primary = value;
    if (value === 'none') { s.loras.secondary = ''; s.loras.extra = []; }
  } else if (slotKey === 'upscale') {
    const [kind, val] = String(value).split(':');
    if (kind === 'latent') s.upscale.latent = s.upscale.latent === val ? 'off' : val;
    else if (kind === 'pixel') { s.upscale.pixel = s.upscale.pixel === val ? 'off' : val; s.upscale.pixel_scale = val === 'relayvsr-x4' ? 4.0 : 2.0; }
  } else if (slotKey === 'hardware') {
    if (value === 'auto') { s.hardware.vram_policy = 'auto'; s.hardware.refiner_residency = 'auto'; }
    else if (value === 'low_vram') { s.hardware.vram_policy = 'low_vram'; s.hardware.refiner_residency = 'host'; if (s.upscale.pixel !== 'off' && !s.upscale.pixel_tile) s.upscale.pixel_tile = 512; }
    else if (value === 'nvenc') s.hardware.video_codec = s.hardware.video_codec === 'h264_nvenc' ? 'auto' : 'h264_nvenc';
    else if (value === 'sidecar') s.hardware.metadata_mode = s.hardware.metadata_mode === 'sidecar' ? 'embed' : 'sidecar';
  }
  _pwState.selectedSlot = slotKey; _pwState.snapSlot = slotKey;
  renderPresetWorkshop(); _pwScheduleLiveHudPreview();
  setTimeout(() => { _pwState.snapSlot = ''; }, 460);
}

export function pwEjectSlot(slotKey) {
  if (slotKey === 'loras') { _pwState.slots.loras.primary = 'none'; _pwState.slots.loras.secondary = ''; _pwState.slots.loras.extra = []; }
  else if (slotKey === 'upscale') { _pwState.slots.upscale.latent = 'off'; _pwState.slots.upscale.pixel = 'off'; }
  _pwState.activeSceneId = ''; renderPresetWorkshop(); _pwScheduleLiveHudPreview();
  toast('已拔下该插槽模块，回到空槽直跳过状态');
}

export function pwUpdateField(slotKey, field, val) {
  if (!_pwState.slots[slotKey]) return;
  _pwState.slots[slotKey][field] = val;
  if (slotKey === 'sampling' && ['sampler', 'steps', 'knots', 'cfg', 'shift'].includes(field)) _pwState.slots.sampling.preset = 'custom';
  _pwState.activeSceneId = ''; renderPresetWorkshop(); _pwScheduleLiveHudPreview();
}

export function pwAddExtraLora() { _pwState.slots.loras.extra.push({ file: '', strength: 0.8, mode: 'auto' }); renderPresetWorkshop(); }
export function pwUpdateExtraLora(idx, field, val) { const it = _pwState.slots.loras.extra?.[idx]; if (!it) return; it[field] = val; renderPresetWorkshop(); _pwScheduleLiveHudPreview(); }
export function pwRemoveExtraLora(idx) { _pwState.slots.loras.extra?.splice?.(idx, 1); renderPresetWorkshop(); _pwScheduleLiveHudPreview(); }
export function pwToggleBonusDock() { _pwState.bonusOpen = !_pwState.bonusOpen; renderPresetWorkshop(); }

export function pwToggleBonus(kind) {
  const s = _pwState.slots;
  if (kind === 'controlnet') s.bonus.controlnet = s.bonus.controlnet && s.bonus.controlnet !== 'off' ? 'off' : 'auto';
  else if (kind === 'refmod') s.bonus.refmod = !s.bonus.refmod;
  else if (kind === 'inpaint') { s.bonus.inpaint = !s.bonus.inpaint; if (s.bonus.inpaint) { s.bonus.extend = false; s.base.submode = 'inpaint'; } else if (s.base.submode === 'inpaint') s.base.submode = 'standard'; }
  else if (kind === 'extend') { s.base.target_task = 'video'; s.bonus.extend = !s.bonus.extend; if (s.bonus.extend) { s.bonus.inpaint = false; s.base.submode = 'extend'; } else if (s.base.submode === 'extend') s.base.submode = 'fl2va'; }
  renderPresetWorkshop(); _pwScheduleLiveHudPreview();
}

export function pwOnPartDragStart(ev, slotKey, value) { try { ev.dataTransfer.setData('text/plain', JSON.stringify({ slotKey, value })); ev.dataTransfer.effectAllowed = 'copy'; } catch {} }
export function pwOnSlotDragOver(ev, slotKey) { ev.preventDefault(); if (ev.currentTarget?.dataset?.slot === slotKey) ev.currentTarget.classList.add('is-dragover'); }
export function pwOnSlotDragLeave(ev) { ev.currentTarget?.classList?.remove('is-dragover'); }
export function pwOnSlotDrop(ev, slotKey) {
  ev.preventDefault(); ev.currentTarget?.classList?.remove('is-dragover');
  try {
    const data = JSON.parse(ev.dataTransfer?.getData('text/plain') || '');
    if (data?.slotKey === slotKey && data.value != null) pwMountPart(slotKey, data.value);
    else if (data?.slotKey) toast('请将模块拖入对应颜色的插槽');
  } catch {}
}

export function pwApplyPreviewFix(idx) {
  const patch = _pwState.previewPlan?.conflicts?.[idx]?.fix_patch;
  if (!patch) return;
  const s = _pwState.slots;
  if (patch.window_mode != null) s.sampling.window_mode = patch.window_mode;
  if (patch.lora != null) s.loras.primary = patch.lora;
  if (patch.sampler != null) s.sampling.sampler = patch.sampler;
  if (patch.steps != null) s.sampling.steps = Number(patch.steps);
  if (patch.cfg != null) s.sampling.cfg = Number(patch.cfg);
  if (patch.mp != null) s.base.mp = String(patch.mp);
  if (patch.dit_quant != null) s.base.dit_quant = patch.dit_quant;
  if (patch.refiner_residency != null) s.hardware.refiner_residency = patch.refiner_residency;
  if (patch.metadata_mode != null) s.hardware.metadata_mode = patch.metadata_mode;
  renderPresetWorkshop(); _pwScheduleLiveHudPreview(true);
  toast('已自动修复参数冲突');
}

export function pwOpenProCaptureModal(taskKind) {
  _pwEnsureGlobalModals();
  const prevMode = store.mode;
  store.mode = 'pro';
  _pwHydrateFromWorkspace(taskKind || store.task);
  store.mode = prevMode;
  _pwState.pendingOrigin = 'pro_capture';
  pwOpenSaveModal('', '💾 打包当前专业模式全套参数为通用配置卡');
}

export function pwOpenSaveModal(editId = '', customTitle = '') {
  _pwEnsureGlobalModals();
  _pwState.saveEditId = editId || '';
  if (!customTitle) _pwState.pendingOrigin = editId ? (_pwGetRecipes().find(r => r.id === editId)?.origin || 'workshop') : 'workshop';
  const titleEl = document.getElementById('pwSaveModalTitle');
  if (titleEl) titleEl.textContent = customTitle || '💾 打包保存到我的配置夹（通用协议 v2）';
  const ex = editId ? _pwGetRecipes().find(r => r.id === editId) : null;
  const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  if (ex) {
    setV('pwSaveName', ex.name || ''); setV('pwSaveDesc', ex.desc || '');
    setV('pwSaveTags', Array.isArray(ex.scene_tags) ? ex.scene_tags.join(', ') : '');
    setV('pwSaveAuthor', ex.author || '');
  } else {
    const scene = _PW_SCENE_CARDS.find(c => c.id === _pwState.activeSceneId);
    const prefix = _pwState.pendingOrigin === 'pro_capture' ? '专业全套配置' : (scene ? `${scene.title} · 我的定制` : '我的配置方案');
    setV('pwSaveName', `${prefix} #${_pwGetRecipes().filter(r => !r.builtin).length + 1}`);
    setV('pwSaveDesc', `${_pwSlotSummary('base').main} · ${_pwSlotSummary('sampling').main}`);
    setV('pwSaveTags', _pwState.pendingOrigin === 'pro_capture' ? '专业打包, 通用协议v2' : (_pwState.slots.hardware.vram_policy === 'low_vram' ? '小显存防爆, 稳跑' : '工坊定制, 通用协议v2'));
    setV('pwSaveAuthor', '');
  }
  document.getElementById('pwSaveModal')?.classList?.remove('hidden');
}

export function pwCloseSaveModal() { document.getElementById('pwSaveModal')?.classList?.add('hidden'); }

export async function pwConfirmSavePreset() {
  const name = (document.getElementById('pwSaveName')?.value || '').trim();
  if (!name) return toast('请先填写配置名称');
  const desc = (document.getElementById('pwSaveDesc')?.value || '').trim();
  const tagsRaw = (document.getElementById('pwSaveTags')?.value || '').trim();
  const author = (document.getElementById('pwSaveAuthor')?.value || '').trim();
  const scene_tags = tagsRaw ? tagsRaw.split(/[,，\s]+/).map(x => x.trim()).filter(Boolean).slice(0, 8) : [];
  const compiled = _pwCompileToV2Payload();
  const origin = _pwState.pendingOrigin || 'workshop';
  try {
    const res = await callApiJson('/api/recipes', {
      method: 'POST',
      body: JSON.stringify({
        id: _pwState.saveEditId || '', name, desc, author, origin,
        badge: origin === 'pro_capture' ? '专业打包 v2' : '工坊配置 v2',
        source: origin, schema_version: 2, target_task: compiled.target_task,
        recommended_vram_gb: compiled.recommended_vram_gb, scene_tags,
        required_models: compiled.required_models, slots: compiled.slots, params: compiled.params,
      }),
    });
    store.recipes = res.recipes || []; globalThis.recipes = store.recipes;
    _pwState.activeSavedId = res.recipe?.id || ''; _pwState.activeSceneId = '';
    if (res.recipe && state[compiled.target_task]) state[compiled.target_task].activePreset = res.recipe;
    pwCloseSaveModal(); renderRecipePills(); renderBeginnerPresetDocks();
    if (_pwState.open) renderPresetWorkshop();
    toast(`已打包保存到我的配置夹（新手模式立即可选）：${_pwGetI18n()?.protect?.(name) || name}`);
  } catch (err) { toast('保存失败：' + (err?.message || err)); }
}

export function pwLoadSavedRecipe(id) {
  const rec = _pwGetRecipes().find(r => r.id === id);
  if (!rec) return;
  _pwHydrateFromRecipe(rec); _pwState.activeSavedId = rec.id; _pwState.activeSceneId = '';
  renderPresetWorkshop(); _pwScheduleLiveHudPreview(true);
  toast(`已载入配置：${rec.name}`);
}

export function pwToggleDefaultRecipe(id) {
  const cur = _pwGetStorage(_PW_DEFAULT_RECIPE_KEY) || '';
  _pwSetStorage(_PW_DEFAULT_RECIPE_KEY, cur === id ? '' : id);
  toast(cur === id ? '已取消启动默认配置' : '已设为启动默认配置（下次打开自动套用）');
  renderPresetWorkshop();
}

export async function pwDeleteSavedRecipe(id) {
  try {
    const res = await callApiJson('/api/recipes/' + encodeURIComponent(id), { method: 'DELETE' });
    store.recipes = res.recipes || []; globalThis.recipes = store.recipes;
    if (_pwState.activeSavedId === id) _pwState.activeSavedId = '';
    if (_pwGetStorage(_PW_DEFAULT_RECIPE_KEY) === id) _pwSetStorage(_PW_DEFAULT_RECIPE_KEY, '');
    ['video', 'swap', 'image'].forEach(k => { if (state[k]?.activePreset?.id === id) state[k].activePreset = null; });
    renderRecipePills(); renderBeginnerPresetDocks();
    if (_pwState.open) renderPresetWorkshop();
    toast('已删除该自定义配置');
  } catch (err) { toast(err?.message || '删除失败'); }
}

function _pwDownloadJsonFile(filename, dataObj) {
  if (typeof Blob !== 'function' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return toast('当前环境不支持文件下载');
  const url = URL.createObjectURL(new Blob([JSON.stringify(dataObj, null, 2)], { type: 'application/json;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body?.appendChild?.(a); a.click?.(); a.remove?.();
  setTimeout(() => URL.revokeObjectURL?.(url), 1000);
}

export function pwExportCurrentJson() {
  const compiled = _pwCompileToV2Payload();
  const scene = _PW_SCENE_CARDS.find(c => c.id === _pwState.activeSceneId);
  const saved = _pwGetRecipes().find(r => r.id === _pwState.activeSavedId);
  const name = saved?.name || scene?.title || 'Tela_Workshop_Preset';
  const author = (document.getElementById('pwSaveAuthor')?.value || saved?.author || '').trim();
  const safeName = String(name).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 48) || 'tela_preset';
  _pwDownloadJsonFile(`${safeName}.tela-preset.json`, { id: saved?.id || `preset_${Date.now()}`, name, author, origin: saved?.origin || 'workshop', builtin: false, badge: 'Tela 分享卡 v2', source: 'tela_preset_v2', desc: saved?.desc || scene?.desc || '由 Tela Studio 配置工坊导出的全链路配置分享卡', saved_at: new Date().toISOString().slice(0, 16).replace('T', ' '), schema_version: 2, target_task: compiled.target_task, recommended_vram_gb: compiled.recommended_vram_gb, required_models: compiled.required_models, scene_tags: saved?.scene_tags || ['Tela工坊', compiled.target_task], slots: compiled.slots, params: compiled.params });
  toast(`已导出分享卡：${safeName}.tela-preset.json`);
}

export function pwExportRecipeById(id) {
  const rec = _pwGetRecipes().find(r => r.id === id);
  if (!rec) return;
  const safeName = String(rec.name || id).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 48);
  _pwDownloadJsonFile(`${safeName}.tela-preset.json`, { schema_version: 2, ...rec });
  toast(`已导出：${safeName}.tela-preset.json`);
}

/* --- Universal Importer (Tela Preset v2 + ComfyUI JSON) --- */

export function pwOpenUniversalImporter(preferredTask = '') {
  _pwEnsureGlobalModals();
  _pwState.importTargetTask = ['video', 'swap', 'image'].includes(preferredTask) ? preferredTask : (store.task || 'video');
  _pwState.importDraft = null;
  const ta = document.getElementById('pwImportJsonText'); if (ta) ta.value = '';
  const pv = document.getElementById('pwImportPreviewBox'); if (pv) pv.innerHTML = '';
  const btn = document.getElementById('pwBtnCommitImport'); if (btn) btn.disabled = true;
  document.getElementById('pwImportModal')?.classList?.remove('hidden');
}

export function pwCloseImportModal() { document.getElementById('pwImportModal')?.classList?.add('hidden'); }
export function pwTriggerImportPick() { _pwEnsureGlobalModals(); document.getElementById('pwImportFileInput')?.click?.(); }
export function pwOnImportDragOver(ev) { ev.preventDefault(); document.getElementById('pwImportDrop')?.classList?.add('is-dragover'); }
export function pwOnImportDragLeave() { document.getElementById('pwImportDrop')?.classList?.remove('is-dragover'); }
export function pwOnImportDrop(ev) { ev.preventDefault(); document.getElementById('pwImportDrop')?.classList?.remove('is-dragover'); const f = ev.dataTransfer?.files?.[0]; if (f) _pwReadAndImportFile(f); }
export function pwOnModalImportDragOver(ev) { ev.preventDefault(); document.getElementById('pwModalImportDrop')?.classList?.add('is-dragover'); }
export function pwOnModalImportDragLeave() { document.getElementById('pwModalImportDrop')?.classList?.remove('is-dragover'); }
export function pwOnModalImportDrop(ev) { ev.preventDefault(); document.getElementById('pwModalImportDrop')?.classList?.remove('is-dragover'); const f = ev.dataTransfer?.files?.[0]; if (f) _pwReadAndImportFile(f, { previewInModal: true }); }
export function pwHandleImportFile(ev) { const f = ev.target?.files?.[0]; if (f) _pwReadAndImportFile(f, { previewInModal: !document.getElementById('pwImportModal')?.classList?.contains('hidden') }); if (ev.target) ev.target.value = ''; }

async function _pwParseRawImportText(raw, fallbackName = '导入配置') {
  const parsed = JSON.parse(raw);
  if (parsed && typeof parsed === 'object' && (parsed.schema_version || (parsed.params && parsed.name))) {
    _pwHydrateFromRecipe(parsed);
    const compiled = _pwCompileToV2Payload();
    return {
      kindLabel: 'Tela 通用配置卡 v2',
      highlights: [
        `任务：${compiled.target_task.toUpperCase()}`,
        `底模与模式：${_pwSlotSummary('base').main}`,
        `采样流派：${_pwSlotSummary('sampling').main}`,
        ...(compiled.slots.upscale.latent !== 'off' || compiled.slots.upscale.pixel !== 'off' ? [`画质放大：${_pwSlotSummary('upscale').main}`] : []),
      ],
      saveBody: {
        name: String(parsed.name || fallbackName).trim(),
        desc: String(parsed.desc || '导入的配置分享卡'),
        author: String(parsed.author || '').trim(),
        origin: parsed.origin || 'imported',
        badge: '导入分享卡',
        source: 'tela_preset_v2',
        schema_version: 2,
        target_task: compiled.target_task,
        recommended_vram_gb: parsed.recommended_vram_gb || compiled.recommended_vram_gb,
        required_models: Array.isArray(parsed.required_models) ? parsed.required_models : compiled.required_models,
        scene_tags: Array.isArray(parsed.scene_tags) ? parsed.scene_tags : ['导入配置'],
        slots: compiled.slots,
        params: compiled.params,
      },
    };
  }
  const comfy = await callApiJson('/api/recipes/parse-comfy', { method: 'POST', body: JSON.stringify({ raw_json: raw }) });
  _pwHydrateFromRecipe({ name: comfy.suggested_name || fallbackName, target_task: 'video', params: comfy.params || {} });
  const compiled = _pwCompileToV2Payload();
  const reqModels = [...new Set([...(compiled.required_models || []), ...(comfy.params?.referenced_models || [])])];
  return {
    kindLabel: 'ComfyUI 工作流自动提取',
    highlights: (comfy.highlights || []).map(h => `${h.key}：${h.value}`),
    saveBody: {
      name: comfy.suggested_name || fallbackName,
      desc: '从 ComfyUI 工作流自动提取 Sigmas / Spark / LoRA 与画质参数',
      author: '',
      origin: 'comfyui',
      badge: 'ComfyUI 提取',
      source: 'comfyui',
      schema_version: 2,
      target_task: compiled.target_task,
      recommended_vram_gb: compiled.recommended_vram_gb,
      required_models: reqModels,
      scene_tags: ['ComfyUI提取', 'Sigmas曲线'],
      slots: compiled.slots,
      params: compiled.params,
    },
  };
}

export async function pwParseImportTextarea() {
  const raw = (document.getElementById('pwImportJsonText')?.value || '').trim();
  if (!raw) return toast('请先粘贴 JSON 文本或拖入文件');
  try {
    const draft = await _pwParseRawImportText(raw, '粘贴导入配置');
    _pwState.importDraft = draft;
    const pv = document.getElementById('pwImportPreviewBox');
    if (pv) {
      pv.innerHTML = `<div class="pw-imp-preview"><strong>✓ 已识别为：${esc(draft.kindLabel)} —「${esc(draft.saveBody.name)}」</strong>${draft.highlights.slice(0, 6).map(h => `<div>• ${esc(h)}</div>`).join('')}</div>`;
    }
    const btn = document.getElementById('pwBtnCommitImport'); if (btn) btn.disabled = false;
  } catch (err) {
    toast('解析失败：' + (err?.message || '请检查是否为有效的 JSON'));
  }
}

export async function pwCommitUniversalImport() {
  if (!_pwState.importDraft?.saveBody) return;
  try {
    const res = await callApiJson('/api/recipes', { method: 'POST', body: JSON.stringify(_pwState.importDraft.saveBody) });
    store.recipes = res.recipes || []; globalThis.recipes = store.recipes;
    const rec = res.recipe;
    _pwState.activeSavedId = rec?.id || '';
    pwCloseImportModal();
    renderRecipePills();
    const targetT = rec?.target_task || 'video';
    if (_pwState.open) { renderPresetWorkshop(); _pwScheduleLiveHudPreview(true); }
    else if (store.mode === 'beginner') { pwApplyPresetToBeginner(targetT, rec.id); }
    else { _pwHydrateFromRecipe(rec); pwApplyAndGo(); }
    toast(`已一键导入并套用配置卡：${rec?.name || ''}`);
  } catch (err) { toast('保存导入配置失败：' + (err?.message || err)); }
}

function _pwReadAndImportFile(file, opts = {}) {
  if (typeof FileReader !== 'function') return;
  const reader = new FileReader();
  reader.onload = async () => {
    const raw = String(reader.result || '').trim();
    if (!raw) return toast('文件内容为空');
    const cleanName = file.name.replace(/\.tela-preset\.json$|\.json$/i, '');
    if (opts.previewInModal) {
      const ta = document.getElementById('pwImportJsonText'); if (ta) ta.value = raw;
      await pwParseImportTextarea();
      return;
    }
    try {
      const draft = await _pwParseRawImportText(raw, cleanName);
      _pwState.importDraft = draft;
      await pwCommitUniversalImport();
    } catch (err) { toast('导入失败：' + (err?.message || '请检查是否为有效的 JSON 文件')); }
  };
  reader.readAsText(file, 'utf-8');
}

/* ================= APPLY TO WORKSPACE & EIGA HANDOFF ================= */

function _pwSetDomVal(id, val) { const el = document.getElementById(id); if (el && val != null) el.value = String(val); }

async function _pwSyncSettingsIfChanged(s) {
  const curCfg = _pwGetStatus()?.config || {};
  const settingsPatch = {};
  if (s.hardware.vram_policy && s.hardware.vram_policy !== curCfg.vram_policy) settingsPatch.vram_policy = s.hardware.vram_policy;
  if (s.hardware.video_codec && s.hardware.video_codec !== curCfg.video_codec) settingsPatch.video_codec = s.hardware.video_codec;
  if (Object.keys(settingsPatch).length) {
    try {
      const updated = await callApiJson('/api/settings', { method: 'POST', body: JSON.stringify(settingsPatch) });
      if (store.appStatus && updated?.config) store.appStatus.config = updated.config;
    } catch {}
  }
}

export async function pwApplyAndGo() {
  _pwEnforceFoolproofing();
  const compiled = _pwCompileToV2Payload();
  const s = _pwState.slots;
  const targetTask = compiled.target_task;
  const keepBeginner = _pwState.returnMode === 'beginner';

  await _pwSyncSettingsIfChanged(s);

  const activeScene = _PW_SCENE_CARDS.find(c => c.id === _pwState.activeSceneId);
  const activeSaved = _pwGetRecipes().find(r => r.id === _pwState.activeSavedId);
  if (state[targetTask]) {
    state[targetTask].activePreset = {
      id: activeSaved?.id || activeScene?.id || `workshop_${Date.now()}`,
      name: activeSaved?.name || activeScene?.title || '工坊定制配置',
      icon: activeScene?.icon || '⚡',
      desc: activeSaved?.desc || activeScene?.desc || `${_pwSlotSummary('base').main} · ${_pwSlotSummary('sampling').main}`,
      origin: activeSaved?.origin || (activeScene ? 'builtin' : 'workshop'),
      author: activeSaved?.author || '',
      ...compiled,
    };
    if (keepBeginner) {
      _pwState.begOptMediaOpen[targetTask] = false;
      _pwState.begStep[targetTask] = _pwPresetNeedsMedia(state[targetTask].activePreset, targetTask) ? 'media' : 'prompt';
    }
  }

  closePresetWorkshop({ skipRestoreView: true });
  setMode(keepBeginner ? 'beginner' : 'pro', false);
  setTask(targetTask);

  if (targetTask === 'video') {
    if (['standard', 'multiref', 'fl2va', 'inpaint', 'extend'].includes(s.base.submode)) setVidSubmode(s.base.submode);
    if (!keepBeginner) {
      const matchedBuiltin = activeScene?.recipeId;
      if (matchedBuiltin && _pwGetRecipes().some(r => r.id === matchedBuiltin)) applyRecipe(matchedBuiltin, { preserveCanvas: false });
    }
    _pwSetDomVal('pvCkpt', s.base.checkpoint || 'auto'); _pwSetDomVal('pvDitQuant', s.base.dit_quant || 'auto');
    syncVidField('aspect', s.base.aspect || '16:9'); syncVidField('mp', s.base.mp || '0.98');
    const secStr = String(s.base.seconds || 5);
    if (['2.5', '3', '5', '10', '15', '20', '30', '45', '60', '90', '120'].includes(secStr)) onVidDurPreset(keepBeginner ? 'b' : 'p', secStr);
    else syncVidField('seconds', Number(s.base.seconds || 5));
    _pwSetDomVal('pvDwd', s.sampling.dwd_adapter || ''); refreshCompatibilitySelects();
    const loras = _pwGetStatus()?.models?.available_loras || [];
    let chosenLora = s.loras.primary || 'none';
    if (chosenLora === 'auto_lightx2v') chosenLora = loras.find(l => l.filename.toLowerCase().includes('fl2v_turbo_8step'))?.filename || 'none';
    else if (chosenLora === 'auto_anyflow2') chosenLora = loras.find(l => l.filename.toLowerCase().includes('anyflow'))?.filename || 'none';
    else if (chosenLora === 'auto_pika') chosenLora = loras.find(l => l.filename.toLowerCase().includes('pika'))?.filename || 'none';
    syncVidField('lora', chosenLora, { skipAlign: true }); syncVidField('loraStr', Number(s.loras.primary_strength ?? 1.0));
    _pwSetDomVal('pvLora2', s.loras.secondary || ''); _pwSetDomVal('pvLora2Str', Number(s.loras.secondary_strength ?? 0.8));
    state.video.extraLoras = (s.loras.extra || []).filter(x => x && x.file).map(x => ({ ...x })); renderExtraLoras('video');
    [['pvSampler', s.sampling.sampler || 'auto'], ['pvSteps', Number(s.sampling.steps ?? 0)], ['pvCfg', Number(s.sampling.cfg ?? 1.0)], ['pvShift', s.sampling.shift || ''], ['pvKnots', s.sampling.knots || ''], ['pvSpark', s.sampling.spark_mode || 'on'], ['pvTau', s.sampling.spark_tau ?? ''], ['pvWarm', s.sampling.spark_warmup ?? ''], ['pvMinRows', s.sampling.spark_min_rows ?? ''], ['pvStepCache', s.sampling.step_cache || 'off'], ['pvSpectral', s.sampling.spectral || 'off'], ['pvWinMode', s.sampling.window_mode || 'auto'], ['pvRefinerRes', s.hardware.refiner_residency || 'auto'], ['pvMetaMode', s.hardware.metadata_mode || 'embed']].forEach(([id, v]) => _pwSetDomVal(id, v));
    state.video.spectral = s.sampling.spectral || 'off'; syncSparkReblockReuse('video', 'on');
    syncLatentUpscale('video', 'latentUpscaler', s.upscale.latent || 'off'); syncLatentUpscale('video', 'mode', s.upscale.latent_mode || 'split'); syncLatentUpscale('video', 'scale', Number(s.upscale.latent_scale || 2.0)); syncLatentUpscale('video', 'denoise', Number(s.upscale.latent_denoise ?? 0.45));
    syncChainedUpscale('video', 'upscaler', s.upscale.pixel || 'off'); syncChainedUpscale('video', 'scale', Number(s.upscale.pixel_scale || 2.0)); syncChainedUpscale('video', 'detail', Number(s.upscale.pixel_detail ?? 1.0)); syncChainedUpscale('video', 'colorFix', s.upscale.pixel_color_fix || 'lab'); syncChainedUpscale('video', 'tile', Number(s.upscale.pixel_tile || 0));
    syncVidField('audio', s.hardware.audio_mode || 'generate'); syncControlField('video', 'controlnet', s.bonus.controlnet || 'off');
    drawSig(); syncBeginnerRecipeSelect(); updateBeginnerSyncBanner();
  } else if (targetTask === 'image') {
    setImgSubmode(s.base.submode === 'inpaint' ? 'inpaint' : 'standard');
    [['piCkpt', s.base.checkpoint || 'auto'], ['piDitQuant', s.base.dit_quant || 'auto'], ['piSteps', Number(s.sampling.steps || 6)], ['piCfg', Number(s.sampling.cfg ?? 1.0)], ['piSampler', s.sampling.sampler || 'auto'], ['piRefinerRes', s.hardware.refiner_residency || 'auto'], ['piMetaMode', s.hardware.metadata_mode || 'embed']].forEach(([id, v]) => _pwSetDomVal(id, v));
    syncImgField('aspect', s.base.aspect || '9:16'); syncImgField('mp', s.base.mp || '4mp'); syncImgField('lora', s.loras.primary || 'none'); syncImgField('loraStr', Number(s.loras.primary_strength ?? 0.8));
    syncChainedUpscale('image', 'upscaler', s.upscale.pixel || 'off'); syncChainedUpscale('image', 'scale', Number(s.upscale.pixel_scale || 2.0)); syncChainedUpscale('image', 'detail', Number(s.upscale.pixel_detail ?? 1.0)); syncChainedUpscale('image', 'colorFix', s.upscale.pixel_color_fix || 'lab'); syncChainedUpscale('image', 'tile', Number(s.upscale.pixel_tile || 0));
  } else {
    setSwapEngine(s.base.submode || 'ref2va', { preserveCkpt: false, preserveMp: true, silent: true });
    [['psCkpt', s.base.checkpoint || 'auto'], ['psDitQuant', s.base.dit_quant || 'auto'], ['psRefinerRes', s.hardware.refiner_residency || 'auto'], ['psMetaMode', s.hardware.metadata_mode || 'embed']].forEach(([id, v]) => _pwSetDomVal(id, v));
    syncSwapField('aspect', s.base.aspect || '9:16'); syncSwapField('mp', s.base.mp || '0.98'); syncSwapField('lora', s.loras.primary || 'none'); syncSwapField('loraStr', Number(s.loras.primary_strength ?? 1.0));
    syncLatentUpscale('swap', 'latentUpscaler', s.upscale.latent || 'off'); syncChainedUpscale('swap', 'upscaler', s.upscale.pixel || 'off'); syncChainedUpscale('swap', 'tile', Number(s.upscale.pixel_tile || 0)); syncControlField('swap', 'controlnet', s.bonus.controlnet || 'off');
  }
  renderBeginnerPresetDocks();
  schedulePreview(true);
  toast(`⚡ 全套配置已装入「${targetTask === 'image' ? '超清生图' : (targetTask === 'swap' ? '视频换人' : '视频生成')}」，可以直接开跑！`);
}

export async function pwHandoffToEiga(explicitRecipeId = '') {
  _pwEnsureGlobalModals();
  let rid = explicitRecipeId || _pwState.activeSavedId || _PW_SCENE_CARDS.find(c => c.id === _pwState.activeSceneId)?.recipeId || '';
  if (!rid) {
    try {
      const compiled = _pwCompileToV2Payload();
      const res = await callApiJson('/api/recipes', { method: 'POST', body: JSON.stringify({ name: `工坊同步配置 ${new Date().toTimeString().slice(0, 5)}`, desc: '同步给 Eiga · 一幕 的全链路配置 v2', origin: 'workshop', badge: 'Eiga同步', source: 'workshop_v2', schema_version: 2, target_task: compiled.target_task, recommended_vram_gb: compiled.recommended_vram_gb, required_models: compiled.required_models, scene_tags: ['Eiga联动'], slots: compiled.slots, params: compiled.params }) });
      store.recipes = res.recipes || []; globalThis.recipes = store.recipes; rid = res.recipe?.id || ''; _pwState.activeSavedId = rid;
      renderRecipePills(); renderBeginnerPresetDocks(); if (_pwState.open) renderPresetWorkshop();
    } catch {}
  }
  let eigaOnline = false;
  try {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 1200) : null;
    const resp = await fetch('http://127.0.0.1:18473/api/handoff/ping', { method: 'GET', mode: 'cors', ...(ctrl ? { signal: ctrl.signal } : {}) });
    if (timer) clearTimeout(timer);
    eigaOnline = !!(resp && resp.ok);
  } catch { eigaOnline = false; }
  if (eigaOnline) {
    if (typeof window.open === 'function') window.open(`http://127.0.0.1:18473/?telaRecipe=${encodeURIComponent(rid)}`, '_blank', 'noopener');
    toast('已检测到本机 Eiga · 一幕，正在携带当前配置跳转！');
  } else {
    document.getElementById('pwEigaModal')?.classList?.remove('hidden');
  }
}

export function pwCloseEigaModal() { document.getElementById('pwEigaModal')?.classList?.add('hidden'); }

export function initPresetWorkshop() {
  _pwEnsureGlobalModals();
  const defId = _pwGetStorage(_PW_DEFAULT_RECIPE_KEY);
  if (defId) {
    const rec = _pwGetRecipes().find(r => r.id === defId);
    if (rec) {
      _pwHydrateFromRecipe(rec);
      const t = rec.target_task || 'video';
      if (state[t]) {
        state[t].activePreset = rec;
        _pwState.begStep[t] = _pwPresetNeedsMedia(rec, t) ? 'media' : 'prompt';
      }
      applyRecipe(rec.id, { preserveCanvas: true });
    }
  }
  renderBeginnerPresetDocks();
}

registerActions({
  openPresetWorkshop, closePresetWorkshop, togglePresetWorkshop, renderPresetWorkshop, initPresetWorkshop,
  renderBeginnerPresetDocks, pwToggleBegPicker, pwWizGo, pwWizNext, pwWizPrev, pwWizBackToChoose, pwWizToggleOptMedia,
  pwBegSetField, pwClearBeginnerPreset, pwApplyPresetToBeginner,
  pwOnBegDockDragOver, pwOnBegDockDragLeave, pwOnBegDockDrop,
  pwSelectSlot, pwSetTargetTask, pwSelectSceneCard, pwMountPart, pwEjectSlot, pwUpdateField,
  pwAddExtraLora, pwUpdateExtraLora, pwRemoveExtraLora, pwToggleBonusDock, pwToggleBonus,
  pwOnPartDragStart, pwOnSlotDragOver, pwOnSlotDragLeave, pwOnSlotDrop, pwApplyPreviewFix,
  pwOpenProCaptureModal, pwOpenSaveModal, pwCloseSaveModal, pwConfirmSavePreset,
  pwOpenUniversalImporter, pwCloseImportModal, pwOnModalImportDragOver, pwOnModalImportDragLeave, pwOnModalImportDrop,
  pwParseImportTextarea, pwCommitUniversalImport,
  pwLoadSavedRecipe, pwToggleDefaultRecipe, pwDeleteSavedRecipe,
  pwExportCurrentJson, pwExportRecipeById, pwTriggerImportPick,
  pwOnImportDragOver, pwOnImportDragLeave, pwOnImportDrop, pwHandleImportFile,
  pwApplyAndGo, pwHandoffToEiga, pwCloseEigaModal,
});
