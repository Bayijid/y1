/* ==========================================================================
   YTGrabber 2027 — Client-Side Thumbnail Engine & Creator Studio
   Zero external dependencies. Runs 100% in the browser.
   ========================================================================== */

(function (root) {
    'use strict';

    const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
    const HISTORY_KEY = 'ytgrabber_history_2027';
    const MAX_HISTORY = 8;
    const MAX_BATCH = 25;
    const DEFAULT_DEMO_ID = 'k8mOAV0KJLE';

    const PRIMARY_VARIANTS = [
        {
            id: 'maxres_jpg',
            label: 'MaxRes HD',
            tag: 'JPG',
            expected: '1280×720',
            ext: 'jpg',
            url: (id) => `https://img.youtube.com/vi/${id}/maxresdefault.jpg`
        },
        {
            id: 'maxres_webp',
            label: 'MaxRes WebP',
            tag: 'WebP',
            expected: '1280×720',
            ext: 'webp',
            url: (id) => `https://img.youtube.com/vi_webp/${id}/maxresdefault.webp`
        },
        {
            id: 'hq720',
            label: '720p HD',
            tag: 'JPG',
            expected: '1280×720',
            ext: 'jpg',
            url: (id) => `https://img.youtube.com/vi/${id}/hq720.jpg`
        },
        {
            id: 'sd',
            label: 'SD (4:3)',
            tag: 'JPG',
            expected: '640×480',
            ext: 'jpg',
            hasLetterbox: true,
            url: (id) => `https://img.youtube.com/vi/${id}/sddefault.jpg`
        },
        {
            id: 'hq',
            label: 'HQ (4:3)',
            tag: 'JPG',
            expected: '480×360',
            ext: 'jpg',
            hasLetterbox: true,
            url: (id) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`
        },
        {
            id: 'mq',
            label: 'MQ (16:9)',
            tag: 'JPG',
            expected: '320×180',
            ext: 'jpg',
            url: (id) => `https://img.youtube.com/vi/${id}/mqdefault.jpg`
        },
        {
            id: 'oar2',
            label: 'Shorts 9:16',
            tag: 'Vertical',
            expected: '9:16',
            ext: 'jpg',
            url: (id) => `https://img.youtube.com/vi/${id}/oar2.jpg`
        }
    ];

    const FRAME_VARIANTS = [
        {
            id: 'hq1',
            label: 'Frame 1 (Start)',
            tag: 'Frame',
            expected: '480×360',
            ext: 'jpg',
            url: (id) => `https://img.youtube.com/vi/${id}/hq1.jpg`
        },
        {
            id: 'hq2',
            label: 'Frame 2 (Middle)',
            tag: 'Frame',
            expected: '480×360',
            ext: 'jpg',
            url: (id) => `https://img.youtube.com/vi/${id}/hq2.jpg`
        },
        {
            id: 'hq3',
            label: 'Frame 3 (End)',
            tag: 'Frame',
            expected: '480×360',
            ext: 'jpg',
            url: (id) => `https://img.youtube.com/vi/${id}/hq3.jpg`
        },
        {
            id: 'default',
            label: 'Micro Thumb',
            tag: 'Tiny',
            expected: '120×90',
            ext: 'jpg',
            allowTiny: true,
            url: (id) => `https://img.youtube.com/vi/${id}/default.jpg`
        }
    ];

    /* ----------------------------------------------------------------------
       Pure Utilities (Exported for Unit Testing)
       ---------------------------------------------------------------------- */

    function extractVideoInfo(rawInput) {
        if (!rawInput || typeof rawInput !== 'string') return null;
        const trimmed = rawInput.trim();
        if (!trimmed) return null;

        if (YT_ID_REGEX.test(trimmed)) {
            return { id: trimmed, isShortsHint: false, isLiveHint: false };
        }

        let candidate = trimmed;
        if (/\s/.test(trimmed)) {
            const urlTokenMatch = trimmed.match(/(?:^|\s)((?:https?:\/\/)?(?:[A-Za-z0-9-]+\.)*(?:youtube\.com|youtu\.be|youtube-nocookie\.com|ytimg\.com)\/[^\s"'<>]+)/i);
            if (!urlTokenMatch) return null;
            candidate = urlTokenMatch[1];
        }

        let parsed;
        try {
            const withScheme = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
            parsed = new URL(withScheme);
        } catch (_) {
            return null;
        }

        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        const isAllowedHost =
            host === 'youtu.be' ||
            host === 'youtube.com' ||
            host.endsWith('.youtube.com') ||
            host === 'youtube-nocookie.com' ||
            host.endsWith('.ytimg.com');

        if (!isAllowedHost) return null;

        let id = null;
        const path = parsed.pathname;
        const isShortsHint = /\/shorts\//i.test(path);
        const isLiveHint = /\/live\//i.test(path);

        if (host === 'youtu.be') {
            const seg = path.split('/').filter(Boolean)[0];
            if (seg && YT_ID_REGEX.test(seg)) id = seg;
        } else if (host.endsWith('.ytimg.com') || host === 'img.youtube.com') {
            const viMatch = path.match(/\/vi(?:_webp)?\/([A-Za-z0-9_-]{11})(?:\/|$)/);
            if (viMatch) id = viMatch[1];
        } else {
            // Check attribution_link nested u= param first if present
            const uParam = parsed.searchParams.get('u');
            if (uParam && uParam.includes('v=')) {
                try {
                    const nested = new URL(uParam, 'https://www.youtube.com');
                    const nv = nested.searchParams.get('v');
                    if (nv && YT_ID_REGEX.test(nv)) id = nv;
                } catch (_) { /* ignore */ }
            }

            if (!id) {
                const vParam = parsed.searchParams.get('v') || parsed.searchParams.get('vi');
                if (vParam && YT_ID_REGEX.test(vParam)) {
                    id = vParam;
                }
            }

            if (!id) {
                const segMatch = path.match(/^\/(?:shorts|live|embed|v|e|vi)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
                if (segMatch) id = segMatch[1];
            }
        }

        if (!id || !YT_ID_REGEX.test(id)) return null;
        return { id, isShortsHint, isLiveHint };
    }

    function extractVideoId(rawInput) {
        const info = extractVideoInfo(rawInput);
        return info ? info.id : null;
    }

    function extractAllVideoIds(rawText, limit = MAX_BATCH) {
        if (!rawText || typeof rawText !== 'string') return [];
        const tokens = rawText.split(/[\s,;]+/).filter(Boolean);
        const seen = new Set();
        const ids = [];

        for (const token of tokens) {
            const id = extractVideoId(token);
            if (id && !seen.has(id)) {
                seen.add(id);
                ids.push(id);
                if (ids.length >= limit) break;
            }
        }
        return ids;
    }

    function slugifyTitle(title, fallback = 'youtube-thumbnail') {
        if (!title || typeof title !== 'string') return fallback;
        const cleaned = title
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 64);
        return cleaned || fallback;
    }

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return '';
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    function compute16x9CropRect(width, height) {
        if (!width || !height) return null;
        const ratio = width / height;
        // Apply only to letterboxed 4:3 images (e.g., 640x480 or 480x360)
        if (ratio >= 1.15 && ratio <= 1.55) {
            const cropHeight = Math.round((width * 9) / 16);
            const sy = Math.max(0, Math.round((height - cropHeight) / 2));
            return { sx: 0, sy, sw: width, sh: cropHeight };
        }
        return null;
    }

    function rgbToHex(r, g, b) {
        const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
    }

    function quantizePaletteFromPixels(rgbaBytes, count = 5) {
        const buckets = new Map();
        const darkBuckets = new Map();
        const step = 24;

        for (let i = 0; i < rgbaBytes.length; i += 4) {
            const a = rgbaBytes[i + 3];
            if (a < 128) continue;
            const r = rgbaBytes[i];
            const g = rgbaBytes[i + 1];
            const b = rgbaBytes[i + 2];

            const kr = Math.min(240, Math.floor(r / step) * step);
            const kg = Math.min(240, Math.floor(g / step) * step);
            const kb = Math.min(240, Math.floor(b / step) * step);
            const key = `${kr},${kg},${kb}`;

            const targetMap = (r + g + b < 36) ? darkBuckets : buckets;
            let entry = targetMap.get(key);
            if (!entry) {
                entry = { rSum: 0, gSum: 0, bSum: 0, n: 0 };
                targetMap.set(key, entry);
            }
            entry.rSum += r;
            entry.gSum += g;
            entry.bSum += b;
            entry.n += 1;
        }

        const sourceMap = buckets.size >= count ? buckets : new Map([...buckets, ...darkBuckets]);
        const sorted = Array.from(sourceMap.values())
            .map((e) => ({
                r: e.rSum / e.n,
                g: e.gSum / e.n,
                b: e.bSum / e.n,
                n: e.n
            }))
            .sort((a, b) => b.n - a.n);

        const picked = [];
        for (const candidate of sorted) {
            const tooClose = picked.some((p) => {
                const dist = Math.hypot(candidate.r - p.r, candidate.g - p.g, candidate.b - p.b);
                return dist < 50;
            });
            if (!tooClose) {
                picked.push(candidate);
                if (picked.length >= count) break;
            }
        }

        // Fill remaining slots if image is nearly monochromatic
        if (picked.length < count) {
            for (const candidate of sorted) {
                const hex = rgbToHex(candidate.r, candidate.g, candidate.b);
                if (!picked.some((p) => rgbToHex(p.r, p.g, p.b) === hex)) {
                    picked.push(candidate);
                    if (picked.length >= count) break;
                }
            }
        }

        return picked.map((p) => rgbToHex(p.r, p.g, p.b));
    }

    // Standard CRC-32 + PKZIP (STORE method 0) zero-dependency generator
    const CRC32_TABLE = (function () {
        const table = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let c = i;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            table[i] = c >>> 0;
        }
        return table;
    })();

    function crc32(bytes) {
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) {
            crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function buildZipBytes(files) {
        const encoder = new TextEncoder();
        const localParts = [];
        const centralParts = [];
        let offset = 0;

        for (const file of files) {
            const nameBytes = encoder.encode(file.name);
            const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
            const crc = crc32(data);

            const localHeader = new Uint8Array(30 + nameBytes.length);
            const lv = new DataView(localHeader.buffer);
            lv.setUint32(0, 0x04034b50, true); // Local file header signature
            lv.setUint16(4, 20, true);         // Version needed (2.0)
            lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
            lv.setUint16(8, 0, true);          // Compression: 0 = STORE
            lv.setUint16(10, 0, true);         // Mod time
            lv.setUint16(12, 0x5421, true);    // Mod date
            lv.setUint32(14, crc, true);
            lv.setUint32(18, data.length, true);
            lv.setUint32(22, data.length, true);
            lv.setUint16(26, nameBytes.length, true);
            lv.setUint16(28, 0, true);
            localHeader.set(nameBytes, 30);

            localParts.push(localHeader, data);

            const centralHeader = new Uint8Array(46 + nameBytes.length);
            const cv = new DataView(centralHeader.buffer);
            cv.setUint32(0, 0x02014b50, true); // Central directory signature
            cv.setUint16(4, 20, true);
            cv.setUint16(6, 20, true);
            cv.setUint16(8, 0x0800, true);
            cv.setUint16(10, 0, true);
            cv.setUint16(12, 0, true);
            cv.setUint16(14, 0x5421, true);
            cv.setUint32(16, crc, true);
            cv.setUint32(20, data.length, true);
            cv.setUint32(24, data.length, true);
            cv.setUint16(28, nameBytes.length, true);
            cv.setUint16(30, 0, true);
            cv.setUint16(32, 0, true);
            cv.setUint16(34, 0, true);
            cv.setUint16(36, 0, true);
            cv.setUint32(38, 0, true);
            cv.setUint32(42, offset, true);
            centralHeader.set(nameBytes, 46);

            centralParts.push(centralHeader);
            offset += localHeader.length + data.length;
        }

        const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
        const eocd = new Uint8Array(22);
        const ev = new DataView(eocd.buffer);
        ev.setUint32(0, 0x06054b50, true);
        ev.setUint16(4, 0, true);
        ev.setUint16(6, 0, true);
        ev.setUint16(8, files.length, true);
        ev.setUint16(10, files.length, true);
        ev.setUint32(12, centralSize, true);
        ev.setUint32(16, offset, true);
        ev.setUint16(20, 0, true);

        const totalSize = offset + centralSize + eocd.length;
        const out = new Uint8Array(totalSize);
        let cursor = 0;
        for (const p of localParts) {
            out.set(p, cursor);
            cursor += p.length;
        }
        for (const p of centralParts) {
            out.set(p, cursor);
            cursor += p.length;
        }
        out.set(eocd, cursor);
        return out;
    }

    const exported = {
        PRIMARY_VARIANTS,
        FRAME_VARIANTS,
        extractVideoInfo,
        extractVideoId,
        extractAllVideoIds,
        slugifyTitle,
        formatBytes,
        compute16x9CropRect,
        quantizePaletteFromPixels,
        crc32,
        buildZipBytes
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }

    /* ----------------------------------------------------------------------
       Browser DOM Controller
       ---------------------------------------------------------------------- */
    if (typeof document === 'undefined') return;

    const $ = (id) => document.getElementById(id);

    const els = {
        modeSingleBtn: $('modeSingleBtn'),
        modeBatchBtn: $('modeBatchBtn'),
        singleModePane: $('singleModePane'),
        batchModePane: $('batchModePane'),
        urlInput: $('urlInput'),
        pasteBtn: $('pasteBtn'),
        clearBtn: $('clearBtn'),
        grabBtn: $('grabBtn'),
        videoMetaBar: $('videoMetaBar'),
        metaBadges: $('metaBadges'),
        videoTitle: $('videoTitle'),
        videoAuthorWrap: $('videoAuthorWrap'),
        watchOnYtLink: $('watchOnYtLink'),
        tabStudioBtn: $('tabStudioBtn'),
        tabAllBtn: $('tabAllBtn'),
        tabMockupBtn: $('tabMockupBtn'),
        allCountBadge: $('allCountBadge'),
        paneStudio: $('paneStudio'),
        paneAll: $('paneAll'),
        paneMockup: $('paneMockup'),
        qualityStrip: $('qualityStrip'),
        previewImg: $('previewImg'),
        previewOverlayPills: $('previewOverlayPills'),
        safeZoneOverlay: $('safeZoneOverlay'),
        exportFormatSelect: $('exportFormatSelect'),
        crop16x9Toggle: $('crop16x9Toggle'),
        safeZoneToggle: $('safeZoneToggle'),
        downloadBtn: $('downloadBtn'),
        copyImageBtn: $('copyImageBtn'),
        copyUrlBtn: $('copyUrlBtn'),
        paletteSwatches: $('paletteSwatches'),
        variantsGrid: $('variantsGrid'),
        framesGrid: $('framesGrid'),
        mockupDarkBtn: $('mockupDarkBtn'),
        mockupLightBtn: $('mockupLightBtn'),
        mockupLayoutGridBtn: $('mockupLayoutGridBtn'),
        mockupLayoutSidebarBtn: $('mockupLayoutSidebarBtn'),
        mockupTitleInput: $('mockupTitleInput'),
        mockupDurationInput: $('mockupDurationInput'),
        ytMockupCanvas: $('ytMockupCanvas'),
        ytFeedGrid: $('ytFeedGrid'),
        batchInput: $('batchInput'),
        batchQualitySelect: $('batchQualitySelect'),
        batchGrabBtn: $('batchGrabBtn'),
        batchZipBtn: $('batchZipBtn'),
        batchZipStatus: $('batchZipStatus'),
        batchGrid: $('batchGrid'),
        historySection: $('historySection'),
        historyStrip: $('historyStrip'),
        clearHistoryBtn: $('clearHistoryBtn'),
        lightboxModal: $('lightboxModal'),
        lightboxImg: $('lightboxImg'),
        lightboxMeta: $('lightboxMeta'),
        lightboxDownloadBtn: $('lightboxDownloadBtn'),
        lightboxCloseBtn: $('lightboxCloseBtn'),
        toastContainer: $('toastContainer')
    };

    // Guard if loaded on another page accidentally
    if (!els.urlInput || !els.previewImg) return;

    const state = {
        mode: 'single',
        activeTab: 'studio',
        videoId: DEFAULT_DEMO_ID,
        isDemo: true,
        isShortsHint: false,
        isLiveHint: false,
        requestToken: 0,
        activeVariantId: 'maxres_jpg',
        probeResults: new Map(), // variantId -> { available, width, height, url, imgEl }
        blobCache: new Map(),    // url -> Blob
        meta: {
            title: 'Cats Watching Stray! Funny Compilation',
            author_name: 'Lion Roar Gamer',
            author_url: 'https://www.youtube.com/@LionRoarGamer'
        },
        croppedPreviewObjectUrl: null,
        lightboxTargetUrl: null,
        lightboxFilename: null,
        mockupTheme: 'dark',
        mockupLayout: 'grid',
        batchItems: []
    };

    function showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast ${type === 'success' ? 'toast-success' : type === 'error' ? 'toast-error' : ''}`;
        toast.textContent = message;
        els.toastContainer.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(6px)';
            toast.style.transition = 'all 0.2s ease';
            setTimeout(() => toast.remove(), 220);
        }, 2800);
    }

    function probeThumbnail(url, allowTiny = false) {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            let settled = false;

            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                resolve({ available: false, width: 0, height: 0, url, imgEl: null });
            }, 6500);

            img.onload = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                const w = img.naturalWidth;
                const h = img.naturalHeight;
                const isPlaceholder = !allowTiny && w === 120 && h === 90;
                if (w === 0 || isPlaceholder) {
                    resolve({ available: false, width: w, height: h, url, imgEl: null });
                } else {
                    resolve({ available: true, width: w, height: h, url, imgEl: img });
                }
            };

            img.onerror = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve({ available: false, width: 0, height: 0, url, imgEl: null });
            };

            img.src = url;
        });
    }

    async function fetchVideoMetadata(videoId) {
        const target = `https://www.youtube.com/watch?v=${videoId}`;
        const endpoints = [
            `https://www.youtube.com/oembed?url=${encodeURIComponent(target)}&format=json`,
            `https://noembed.com/embed?url=${encodeURIComponent(target)}`
        ];

        for (const endpoint of endpoints) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 4200);
            try {
                const res = await fetch(endpoint, { signal: controller.signal });
                clearTimeout(timer);
                if (!res.ok) continue;
                const data = await res.json();
                if (data && data.title) {
                    return {
                        title: String(data.title),
                        author_name: data.author_name ? String(data.author_name) : 'YouTube Creator',
                        author_url: data.author_url ? String(data.author_url) : `https://www.youtube.com/watch?v=${videoId}`,
                        thumbnail_width: data.thumbnail_width || 0,
                        thumbnail_height: data.thumbnail_height || 0
                    };
                }
            } catch (_) {
                clearTimeout(timer);
            }
        }

        return {
            title: `YouTube Video (${videoId})`,
            author_name: 'YouTube Creator',
            author_url: `https://www.youtube.com/watch?v=${videoId}`,
            thumbnail_width: 0,
            thumbnail_height: 0
        };
    }

    async function fetchImageBlob(url) {
        if (state.blobCache.has(url)) {
            return state.blobCache.get(url);
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        state.blobCache.set(url, blob);
        return blob;
    }

    function loadImageElementFromUrl(url) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Image load failed'));
            img.src = url;
        });
    }

    async function createProcessedBlob(url, format, applyCrop16x9) {
        const originalBlob = await fetchImageBlob(url);
        const isNativeFormat = format === 'original';

        // Load into Image for inspection (crop check / format transcode)
        const probeHit = Array.from(state.probeResults.values()).find((p) => p.url === url && p.imgEl);
        const img = probeHit ? probeHit.imgEl : await loadImageElementFromUrl(url);
        const cropRect = applyCrop16x9 ? compute16x9CropRect(img.naturalWidth, img.naturalHeight) : null;

        if (isNativeFormat && !cropRect) {
            return {
                blob: originalBlob,
                ext: url.endsWith('.webp') ? 'webp' : 'jpg',
                width: img.naturalWidth,
                height: img.naturalHeight
            };
        }

        const outW = cropRect ? cropRect.sw : img.naturalWidth;
        const outH = cropRect ? cropRect.sh : img.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');

        if (cropRect) {
            ctx.drawImage(img, cropRect.sx, cropRect.sy, cropRect.sw, cropRect.sh, 0, 0, outW, outH);
        } else {
            ctx.drawImage(img, 0, 0);
        }

        let targetMime = 'image/jpeg';
        let ext = url.endsWith('.webp') ? 'webp' : 'jpg';
        if (format === 'png') {
            targetMime = 'image/png';
            ext = 'png';
        } else if (format === 'webp') {
            targetMime = 'image/webp';
            ext = 'webp';
        } else if (format === 'jpg') {
            targetMime = 'image/jpeg';
            ext = 'jpg';
        } else if (ext === 'webp') {
            targetMime = 'image/webp';
        }

        const quality = targetMime === 'image/png' ? undefined : 0.94;
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, targetMime, quality));
        return { blob, ext, width: outW, height: outH };
    }

    function triggerBlobDownload(blob, filename) {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1200);
    }

    function buildFilename(variantId, width, height, ext) {
        const slug = slugifyTitle(state.meta.title, `yt-${state.videoId}`);
        const dimPart = width && height ? `-${width}x${height}` : `-${variantId}`;
        return `${slug}${dimPart}.${ext}`;
    }

    /* ----------------------------------------------------------------------
       Rendering Functions
       ---------------------------------------------------------------------- */

    function renderMetaBar() {
        els.videoMetaBar.classList.remove('hidden');
        els.metaBadges.textContent = '';

        const idBadge = document.createElement('span');
        idBadge.className = 'badge badge-id';
        idBadge.textContent = `ID: ${state.videoId}`;
        els.metaBadges.appendChild(idBadge);

        if (state.isDemo) {
            const demoBadge = document.createElement('span');
            demoBadge.className = 'badge badge-demo';
            demoBadge.textContent = 'Sample Preview';
            els.metaBadges.appendChild(demoBadge);
        }

        const oarProbe = state.probeResults.get('oar2');
        const isVerticalMeta = state.meta.thumbnail_height > state.meta.thumbnail_width;
        if (state.isShortsHint || (oarProbe && oarProbe.available) || isVerticalMeta) {
            const shortsBadge = document.createElement('span');
            shortsBadge.className = 'badge badge-shorts';
            shortsBadge.textContent = 'YouTube Shorts';
            els.metaBadges.appendChild(shortsBadge);
        }

        if (state.isLiveHint) {
            const liveBadge = document.createElement('span');
            liveBadge.className = 'badge badge-live';
            liveBadge.textContent = 'Live Stream';
            els.metaBadges.appendChild(liveBadge);
        }

        els.videoTitle.textContent = state.meta.title;
        els.videoTitle.title = state.meta.title;

        els.videoAuthorWrap.textContent = 'Channel: ';
        const authorLink = document.createElement('a');
        authorLink.href = state.meta.author_url || `https://www.youtube.com/watch?v=${state.videoId}`;
        authorLink.target = '_blank';
        authorLink.rel = 'noopener noreferrer';
        authorLink.textContent = state.meta.author_name;
        els.videoAuthorWrap.appendChild(authorLink);

        els.watchOnYtLink.href = `https://www.youtube.com/watch?v=${state.videoId}`;

        // Sync mockup editable title if not manually modified
        if (els.mockupTitleInput.dataset.syncedId !== state.videoId) {
            els.mockupTitleInput.value = state.meta.title;
            els.mockupTitleInput.dataset.syncedId = state.videoId;
        }
    }

    function renderQualityStrip() {
        els.qualityStrip.textContent = '';

        for (const variant of PRIMARY_VARIANTS) {
            const probe = state.probeResults.get(variant.id);
            // Hide Shorts-only pill if it's not available and not a Shorts link
            if (variant.id === 'oar2' && !state.isShortsHint && (!probe || !probe.available)) {
                continue;
            }

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'quality-pill';

            const isProbing = !probe;
            const isAvailable = probe && probe.available;

            if (variant.id === state.activeVariantId) {
                btn.classList.add('active');
            }
            if (probe && !isAvailable) {
                btn.classList.add('unavailable');
                btn.disabled = true;
            }

            const top = document.createElement('div');
            top.className = 'qp-top';

            const name = document.createElement('span');
            name.className = 'qp-name';
            name.textContent = variant.label;

            const tag = document.createElement('span');
            tag.className = 'qp-tag';
            tag.textContent = isProbing ? '...' : isAvailable ? variant.tag : 'N/A';

            top.append(name, tag);

            const dims = document.createElement('span');
            dims.className = 'qp-dims';
            if (isProbing) {
                dims.textContent = variant.expected;
            } else if (isAvailable) {
                dims.textContent = `${probe.width} × ${probe.height}`;
            } else {
                dims.textContent = 'Unavailable';
            }

            btn.append(top, dims);
            btn.addEventListener('click', () => {
                if (!isAvailable) return;
                state.activeVariantId = variant.id;
                renderQualityStrip();
                renderHeroPreview();
            });

            els.qualityStrip.appendChild(btn);
        }
    }

    function revokeCroppedPreviewUrl() {
        if (state.croppedPreviewObjectUrl) {
            URL.revokeObjectURL(state.croppedPreviewObjectUrl);
            state.croppedPreviewObjectUrl = null;
        }
    }

    function renderPalette(imgEl) {
        els.paletteSwatches.textContent = '';
        if (!imgEl || !imgEl.naturalWidth) return;

        try {
            const canvas = document.createElement('canvas');
            canvas.width = 48;
            canvas.height = 27;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(imgEl, 0, 0, 48, 27);
            const data = ctx.getImageData(0, 0, 48, 27).data;
            const hexes = quantizePaletteFromPixels(data, 5);

            for (const hex of hexes) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'swatch-btn';
                btn.title = `Copy ${hex}`;

                const colorSpan = document.createElement('span');
                colorSpan.className = 'swatch-color';
                colorSpan.style.backgroundColor = hex;

                const hexSpan = document.createElement('span');
                hexSpan.className = 'swatch-hex';
                hexSpan.textContent = hex;

                btn.append(colorSpan, hexSpan);
                btn.addEventListener('click', async () => {
                    try {
                        await navigator.clipboard.writeText(hex);
                        showToast(`Copied color ${hex}`, 'success');
                    } catch (_) {
                        showToast(`Color: ${hex}`);
                    }
                });
                els.paletteSwatches.appendChild(btn);
            }
        } catch (_) {
            // Canvas fallback silently skipped if unavailable
        }
    }

    async function renderHeroPreview() {
        const variant = PRIMARY_VARIANTS.find((v) => v.id === state.activeVariantId) || PRIMARY_VARIANTS[0];
        const url = variant.url(state.videoId);
        const probe = state.probeResults.get(variant.id);

        revokeCroppedPreviewUrl();

        const shouldCrop = els.crop16x9Toggle.checked && probe && probe.available && probe.imgEl;
        let displayUrl = url;
        let displayW = probe && probe.width ? probe.width : 0;
        let displayH = probe && probe.height ? probe.height : 0;
        let isCroppedApplied = false;

        if (shouldCrop) {
            const rect = compute16x9CropRect(probe.width, probe.height);
            if (rect) {
                try {
                    const res = await createProcessedBlob(url, 'original', true);
                    revokeCroppedPreviewUrl();
                    state.croppedPreviewObjectUrl = URL.createObjectURL(res.blob);
                    displayUrl = state.croppedPreviewObjectUrl;
                    displayW = res.width;
                    displayH = res.height;
                    isCroppedApplied = true;
                } catch (_) { /* ignore crop failure */ }
            }
        }

        els.previewImg.src = displayUrl;
        els.previewImg.alt = `${state.meta.title} (${variant.label})`;

        // Overlay info pills
        els.previewOverlayPills.textContent = '';
        if (displayW && displayH) {
            const dimPill = document.createElement('span');
            dimPill.className = 'overlay-pill';
            dimPill.textContent = `${displayW} × ${displayH}${isCroppedApplied ? ' (16:9 Cropped)' : ''}`;
            els.previewOverlayPills.appendChild(dimPill);
        }

        const fmtPill = document.createElement('span');
        fmtPill.className = 'overlay-pill';
        fmtPill.textContent = variant.tag;
        els.previewOverlayPills.appendChild(fmtPill);

        const videoIdSnapshot = state.videoId;
        // Fetch file size lazily for overlay pill
        fetchImageBlob(url).then((blob) => {
            if (state.videoId !== videoIdSnapshot || state.activeVariantId !== variant.id) return;
            const sizeText = formatBytes(blob.size);
            if (sizeText && !els.previewOverlayPills.querySelector('[data-size-pill]')) {
                const sizePill = document.createElement('span');
                sizePill.className = 'overlay-pill';
                sizePill.dataset.sizePill = '1';
                sizePill.textContent = sizeText;
                els.previewOverlayPills.appendChild(sizePill);
            }
        }).catch(() => {});

        if (probe && probe.imgEl) {
            renderPalette(probe.imgEl);
        }

        renderMockup();
    }

    function createVariantCard(variant) {
        const probe = state.probeResults.get(variant.id);
        const isAvailable = probe && probe.available;
        const url = variant.url(state.videoId);

        const card = document.createElement('article');
        card.className = `variant-card ${probe && !isAvailable ? 'is-unavailable' : ''}`;

        const thumbBox = document.createElement('div');
        thumbBox.className = 'variant-thumb-box';

        if (!probe || isAvailable) {
            const img = document.createElement('img');
            img.src = url;
            img.alt = `${variant.label} thumbnail`;
            img.loading = 'lazy';
            img.addEventListener('click', () => {
                if (isAvailable) {
                    openLightbox(url, `${probe.width} × ${probe.height} · ${variant.label}`, buildFilename(variant.id, probe.width, probe.height, variant.ext));
                }
            });
            thumbBox.appendChild(img);
        }

        const badge = document.createElement('span');
        badge.className = `variant-status-badge ${probe && !isAvailable ? 'missing' : ''}`;
        badge.textContent = !probe ? 'Checking...' : isAvailable ? `${probe.width}×${probe.height}` : 'Unavailable';
        thumbBox.appendChild(badge);

        const body = document.createElement('div');
        body.className = 'variant-body';

        const titleRow = document.createElement('div');
        titleRow.className = 'variant-title-row';

        const name = document.createElement('span');
        name.className = 'variant-name';
        name.textContent = variant.label;

        const dims = document.createElement('span');
        dims.className = 'variant-dims';
        dims.textContent = variant.tag;

        titleRow.append(name, dims);

        const actions = document.createElement('div');
        actions.className = 'variant-actions';

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'btn btn-outline btn-sm';
        dlBtn.textContent = '↓ Save';
        dlBtn.disabled = !isAvailable;
        dlBtn.addEventListener('click', async () => {
            try {
                const format = els.exportFormatSelect.value;
                const { blob, ext, width, height } = await createProcessedBlob(url, format, false);
                triggerBlobDownload(blob, buildFilename(variant.id, width, height, ext));
                showToast(`Downloaded ${variant.label} (${width}×${height})`, 'success');
            } catch (_) {
                window.open(url, '_blank', 'noopener,noreferrer');
            }
        });

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-outline btn-sm';
        copyBtn.textContent = '🔗';
        copyBtn.title = 'Copy direct image URL';
        copyBtn.disabled = !isAvailable;
        copyBtn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(url);
                showToast(`Copied ${variant.label} URL`, 'success');
            } catch (_) {
                showToast('Clipboard permission blocked', 'error');
            }
        });

        actions.append(dlBtn, copyBtn);
        body.append(titleRow, actions);
        card.append(thumbBox, body);
        return card;
    }

    function renderAllGrid() {
        els.variantsGrid.textContent = '';
        els.framesGrid.textContent = '';

        let availableCount = 0;
        for (const variant of PRIMARY_VARIANTS) {
            const p = state.probeResults.get(variant.id);
            if (p && p.available) availableCount++;
            els.variantsGrid.appendChild(createVariantCard(variant));
        }

        for (const frame of FRAME_VARIANTS) {
            const p = state.probeResults.get(frame.id);
            if (p && p.available) availableCount++;
            els.framesGrid.appendChild(createVariantCard(frame));
        }

        els.allCountBadge.textContent = String(availableCount);
    }

    function renderMockup() {
        els.ytMockupCanvas.className = `yt-mockup-canvas ${state.mockupTheme === 'dark' ? 'yt-dark' : 'yt-light'}`;
        els.ytFeedGrid.className = `yt-feed-grid ${state.mockupLayout === 'sidebar' ? 'layout-sidebar' : ''}`;
        els.ytFeedGrid.textContent = '';

        const activeVariant = PRIMARY_VARIANTS.find((v) => v.id === state.activeVariantId) || PRIMARY_VARIANTS[0];
        const previewSrc = els.previewImg.src || activeVariant.url(state.videoId);
        const title = els.mockupTitleInput.value.trim() || state.meta.title;
        const duration = els.mockupDurationInput.value.trim() || '12:34';
        const author = state.meta.author_name || 'Creator';
        const initial = author.charAt(0).toUpperCase() || 'Y';

        // Primary live card
        const mainCard = document.createElement('div');
        mainCard.className = 'yt-card';

        const thumbWrap = document.createElement('div');
        thumbWrap.className = 'yt-thumb-wrap';
        const img = document.createElement('img');
        img.src = previewSrc;
        img.alt = 'Mockup preview';
        const dur = document.createElement('span');
        dur.className = 'yt-duration';
        dur.textContent = duration;
        thumbWrap.append(img, dur);

        const details = document.createElement('div');
        details.className = 'yt-details';
        const avatar = document.createElement('div');
        avatar.className = 'yt-avatar';
        avatar.textContent = initial;
        const textBox = document.createElement('div');
        const hTitle = document.createElement('div');
        hTitle.className = 'yt-title';
        hTitle.textContent = title;
        const sub = document.createElement('div');
        sub.className = 'yt-subline';
        sub.textContent = `${author} · 148K views · 3 hours ago`;
        textBox.append(hTitle, sub);
        details.append(avatar, textBox);
        mainCard.append(thumbWrap, details);
        els.ytFeedGrid.appendChild(mainCard);

        // Two realistic context ghost cards
        const ghostTitles = [
            { title: 'How Top Creators Design High-CTR Thumbnails in 2027', ch: 'Creator Lab · 92K views · 1 day ago', dur: '14:08' },
            { title: 'Color Contrast & Typography Breakdown for Feed Readability', ch: 'Design Studio · 41K views · 4 days ago', dur: '08:45' }
        ];
        for (const g of ghostTitles) {
            const gc = document.createElement('div');
            gc.className = 'yt-card yt-ghost';
            const gWrap = document.createElement('div');
            gWrap.className = 'yt-thumb-wrap';
            const gBox = document.createElement('div');
            gBox.className = 'yt-ghost-box';
            const gDur = document.createElement('span');
            gDur.className = 'yt-duration';
            gDur.textContent = g.dur;
            gWrap.append(gBox, gDur);

            const gDetails = document.createElement('div');
            gDetails.className = 'yt-details';
            const gAv = document.createElement('div');
            gAv.className = 'yt-avatar';
            gAv.style.background = '#334155';
            gAv.textContent = g.ch.charAt(0);
            const gTxt = document.createElement('div');
            const gT = document.createElement('div');
            gT.className = 'yt-title';
            gT.textContent = g.title;
            const gS = document.createElement('div');
            gS.className = 'yt-subline';
            gS.textContent = g.ch;
            gTxt.append(gT, gS);
            gDetails.append(gAv, gTxt);
            gc.append(gWrap, gDetails);
            els.ytFeedGrid.appendChild(gc);
        }
    }

    /* ----------------------------------------------------------------------
       Local Recent History
       ---------------------------------------------------------------------- */

    function readHistory() {
        try {
            const raw = localStorage.getItem(HISTORY_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    function saveToHistory(entry) {
        try {
            const existing = readHistory().filter((item) => item.id !== entry.id);
            const updated = [entry, ...existing].slice(0, MAX_HISTORY);
            localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
            renderHistory();
        } catch (_) { /* ignore storage disabled */ }
    }

    function renderHistory() {
        const items = readHistory();
        if (!items.length) {
            els.historySection.classList.add('hidden');
            els.historyStrip.textContent = '';
            return;
        }
        els.historySection.classList.remove('hidden');
        els.historyStrip.textContent = '';

        for (const item of items) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'history-item';
            btn.title = item.title || item.id;

            const img = document.createElement('img');
            img.src = item.thumbUrl || `https://img.youtube.com/vi/${item.id}/mqdefault.jpg`;
            img.alt = item.title || item.id;
            img.loading = 'lazy';

            const span = document.createElement('span');
            span.className = 'history-item-title';
            span.textContent = item.title || item.id;

            btn.append(img, span);
            btn.addEventListener('click', () => {
                setMode('single');
                els.urlInput.value = `https://www.youtube.com/watch?v=${item.id}`;
                syncClearBtn();
                loadVideo(item.id, { isDemo: false });
            });
            els.historyStrip.appendChild(btn);
        }
    }

    /* ----------------------------------------------------------------------
       Main Single-Video Loader
       ---------------------------------------------------------------------- */

    async function loadVideo(videoId, options = {}) {
        const token = ++state.requestToken;
        state.videoId = videoId;
        state.isDemo = Boolean(options.isDemo);
        state.isShortsHint = Boolean(options.isShortsHint);
        state.isLiveHint = Boolean(options.isLiveHint);
        state.probeResults.clear();

        if (els.mockupTitleInput) {
            els.mockupTitleInput.dataset.syncedId = '';
        }

        // Immediate optimistic preview while probing
        state.activeVariantId = state.isShortsHint ? 'oar2' : 'maxres_jpg';
        els.previewImg.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
        renderQualityStrip();
        renderAllGrid();

        const metaPromise = fetchVideoMetadata(videoId).then((meta) => {
            if (token !== state.requestToken) return;
            state.meta = meta;
            renderMetaBar();
            renderMockup();
        });

        const allVariants = [...PRIMARY_VARIANTS, ...FRAME_VARIANTS];
        await Promise.all(
            allVariants.map(async (variant) => {
                const res = await probeThumbnail(variant.url(videoId), Boolean(variant.allowTiny));
                if (token !== state.requestToken) return;
                state.probeResults.set(variant.id, res);
            })
        );

        if (token !== state.requestToken) return;

        // Pick best available variant automatically
        const preferredOrder = state.isShortsHint
            ? ['oar2', 'maxres_jpg', 'hq720', 'sd', 'hq', 'mq']
            : ['maxres_jpg', 'hq720', 'maxres_webp', 'sd', 'hq', 'mq', 'oar2'];

        const best = preferredOrder.find((id) => {
            const p = state.probeResults.get(id);
            return p && p.available;
        }) || 'hq';

        state.activeVariantId = best;
        renderQualityStrip();
        await renderHeroPreview();
        renderAllGrid();

        await metaPromise;
        if (token !== state.requestToken) return;

        if (!state.isDemo) {
            const bestProbe = state.probeResults.get(best);
            saveToHistory({
                id: videoId,
                title: state.meta.title,
                thumbUrl: (bestProbe && bestProbe.url) || `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`
            });
        }
    }

    /* ----------------------------------------------------------------------
       Batch Mode Controller
       ---------------------------------------------------------------------- */

    async function resolveBestForBatch(videoId, preference) {
        const orderMap = {
            best: ['maxres_jpg', 'hq720', 'sd', 'hq', 'mq'],
            maxres_webp: ['maxres_webp', 'maxres_jpg', 'sd', 'hq'],
            sd: ['sd', 'hq', 'mq'],
            hq: ['hq', 'mq'],
            mq: ['mq', 'hq']
        };
        const candidates = (orderMap[preference] || orderMap.best)
            .map((vid) => PRIMARY_VARIANTS.find((v) => v.id === vid))
            .filter(Boolean);

        const probed = await Promise.all(
            candidates.map(async (variant) => ({
                variant,
                probe: await probeThumbnail(variant.url(videoId))
            }))
        );

        const firstHit = probed.find((item) => item.probe.available);
        if (firstHit) return firstHit;

        const fallback = PRIMARY_VARIANTS.find((v) => v.id === 'hq');
        return {
            variant: fallback,
            probe: { available: true, width: 480, height: 360, url: fallback.url(videoId) }
        };
    }

    async function runBatchExtract() {
        const ids = extractAllVideoIds(els.batchInput.value, MAX_BATCH);
        if (!ids.length) {
            showToast('Paste at least one valid YouTube URL or 11-char ID.', 'error');
            return;
        }

        const pref = els.batchQualitySelect.value;
        els.batchGrabBtn.disabled = true;
        els.batchGrabBtn.textContent = 'Extracting...';
        els.batchZipBtn.classList.add('hidden');
        els.batchZipStatus.textContent = `Processing 0 / ${ids.length}...`;
        els.batchGrid.textContent = '';
        state.batchItems = [];

        let done = 0;
        const results = await Promise.all(
            ids.map(async (id) => {
                const [meta, resolved] = await Promise.all([
                    fetchVideoMetadata(id),
                    resolveBestForBatch(id, pref)
                ]);
                done++;
                els.batchZipStatus.textContent = `Resolved ${done} / ${ids.length}`;
                return { id, meta, ...resolved };
            })
        );

        state.batchItems = results;
        els.batchGrabBtn.disabled = false;
        els.batchGrabBtn.textContent = 'Extract All';
        els.batchZipStatus.textContent = `${results.length} thumbnail${results.length > 1 ? 's' : ''} ready`;
        els.batchZipBtn.classList.remove('hidden');

        for (const item of results) {
            const card = document.createElement('article');
            card.className = 'variant-card';

            const box = document.createElement('div');
            box.className = 'variant-thumb-box';
            const img = document.createElement('img');
            img.src = item.probe.url;
            img.alt = item.meta.title;
            img.loading = 'lazy';
            const fname = `${slugifyTitle(item.meta.title, item.id)}-${item.probe.width}x${item.probe.height}.${item.variant.ext}`;
            img.addEventListener('click', () => {
                openLightbox(item.probe.url, `${item.probe.width}×${item.probe.height} · ${item.meta.title}`, fname);
            });

            const badge = document.createElement('span');
            badge.className = 'variant-status-badge';
            badge.textContent = `${item.probe.width}×${item.probe.height}`;
            box.append(img, badge);

            const body = document.createElement('div');
            body.className = 'variant-body';

            const t = document.createElement('div');
            t.className = 'variant-name';
            t.style.whiteSpace = 'nowrap';
            t.style.overflow = 'hidden';
            t.style.textOverflow = 'ellipsis';
            t.textContent = item.meta.title;
            t.title = item.meta.title;

            const dl = document.createElement('button');
            dl.type = 'button';
            dl.className = 'btn btn-outline btn-sm';
            dl.textContent = '↓ Download';
            dl.addEventListener('click', async () => {
                try {
                    const blob = await fetchImageBlob(item.probe.url);
                    triggerBlobDownload(blob, fname);
                } catch (_) {
                    window.open(item.probe.url, '_blank', 'noopener,noreferrer');
                }
            });

            body.append(t, dl);
            card.append(box, body);
            els.batchGrid.appendChild(card);
        }
    }

    async function downloadBatchZip() {
        if (!state.batchItems.length) return;
        els.batchZipBtn.disabled = true;
        const origLabel = els.batchZipBtn.textContent;
        els.batchZipBtn.textContent = 'Building ZIP...';

        try {
            const usedNames = new Set();
            const entries = [];
            let failedCount = 0;

            for (const item of state.batchItems) {
                try {
                    const blob = await fetchImageBlob(item.probe.url);
                    const buf = await blob.arrayBuffer();
                    let baseName = `${slugifyTitle(item.meta.title, item.id)}-${item.probe.width}x${item.probe.height}`;
                    let candidate = `${baseName}.${item.variant.ext}`;
                    let suffix = 2;
                    while (usedNames.has(candidate)) {
                        candidate = `${baseName}-${suffix++}.${item.variant.ext}`;
                    }
                    usedNames.add(candidate);
                    entries.push({ name: candidate, data: new Uint8Array(buf) });
                } catch (_) {
                    failedCount++;
                }
            }

            if (!entries.length) {
                showToast('Could not fetch any images for ZIP archive.', 'error');
                return;
            }

            const zipBytes = buildZipBytes(entries);
            const zipBlob = new Blob([zipBytes], { type: 'application/zip' });
            triggerBlobDownload(zipBlob, `ytgrabber-batch-${Date.now()}.zip`);
            const note = failedCount ? ` (${failedCount} skipped)` : '';
            showToast(`Exported ${entries.length} thumbnails in ZIP!${note}`, 'success');
        } catch (err) {
            console.error(err);
            showToast('Failed to package ZIP archive.', 'error');
        } finally {
            els.batchZipBtn.disabled = false;
            els.batchZipBtn.textContent = origLabel;
        }
    }

    /* ----------------------------------------------------------------------
       UI Interactions & Event Bindings
       ---------------------------------------------------------------------- */

    function setMode(mode) {
        state.mode = mode;
        const isSingle = mode === 'single';
        els.modeSingleBtn.classList.toggle('active', isSingle);
        els.modeBatchBtn.classList.toggle('active', !isSingle);
        els.modeSingleBtn.setAttribute('aria-pressed', String(isSingle));
        els.modeBatchBtn.setAttribute('aria-pressed', String(!isSingle));
        els.singleModePane.classList.toggle('hidden', !isSingle);
        els.batchModePane.classList.toggle('hidden', isSingle);
    }

    function setTab(tab) {
        state.activeTab = tab;
        els.tabStudioBtn.classList.toggle('active', tab === 'studio');
        els.tabAllBtn.classList.toggle('active', tab === 'all');
        els.tabMockupBtn.classList.toggle('active', tab === 'mockup');

        els.tabStudioBtn.setAttribute('aria-selected', String(tab === 'studio'));
        els.tabAllBtn.setAttribute('aria-selected', String(tab === 'all'));
        els.tabMockupBtn.setAttribute('aria-selected', String(tab === 'mockup'));

        els.paneStudio.classList.toggle('hidden', tab !== 'studio');
        els.paneAll.classList.toggle('hidden', tab !== 'all');
        els.paneMockup.classList.toggle('hidden', tab !== 'mockup');
    }

    function syncClearBtn() {
        els.clearBtn.classList.toggle('hidden', els.urlInput.value.trim().length === 0);
    }

    function handleGrabSubmit() {
        const raw = els.urlInput.value.trim();
        const info = extractVideoInfo(raw);
        if (!info) {
            showToast('Enter a valid YouTube link or 11-character Video ID.', 'error');
            els.urlInput.focus();
            return;
        }
        loadVideo(info.id, {
            isDemo: false,
            isShortsHint: info.isShortsHint,
            isLiveHint: info.isLiveHint
        });
        showToast(`Loaded thumbnail for ${info.id}`, 'success');
    }

    function openLightbox(url, metaText, filename) {
        state.lightboxTargetUrl = url;
        state.lightboxFilename = filename || `thumbnail-${state.videoId}.jpg`;
        els.lightboxImg.src = url;
        els.lightboxMeta.textContent = metaText || '';
        els.lightboxModal.classList.remove('hidden');
        document.body.style.overflow = 'hidden';
    }

    function closeLightbox() {
        els.lightboxModal.classList.add('hidden');
        document.body.style.overflow = '';
    }

    els.modeSingleBtn.addEventListener('click', () => setMode('single'));
    els.modeBatchBtn.addEventListener('click', () => setMode('batch'));

    els.tabStudioBtn.addEventListener('click', () => setTab('studio'));
    els.tabAllBtn.addEventListener('click', () => setTab('all'));
    els.tabMockupBtn.addEventListener('click', () => setTab('mockup'));

    els.urlInput.addEventListener('input', () => {
        syncClearBtn();
        const info = extractVideoInfo(els.urlInput.value);
        if (info && info.id !== state.videoId) {
            loadVideo(info.id, {
                isDemo: false,
                isShortsHint: info.isShortsHint,
                isLiveHint: info.isLiveHint
            });
        }
    });

    els.urlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleGrabSubmit();
        }
    });

    els.grabBtn.addEventListener('click', handleGrabSubmit);

    els.clearBtn.addEventListener('click', () => {
        els.urlInput.value = '';
        syncClearBtn();
        els.urlInput.focus();
    });

    els.pasteBtn.addEventListener('click', async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (!text) {
                showToast('Clipboard is empty.', 'error');
                return;
            }
            els.urlInput.value = text.trim();
            syncClearBtn();
            handleGrabSubmit();
        } catch (_) {
            showToast('Clipboard paste blocked — use Ctrl+V in the box.', 'error');
            els.urlInput.focus();
        }
    });

    document.querySelectorAll('.chip-btn[data-sample]').forEach((chip) => {
        chip.addEventListener('click', () => {
            const sampleUrl = chip.getAttribute('data-sample');
            setMode('single');
            els.urlInput.value = sampleUrl;
            syncClearBtn();
            const info = extractVideoInfo(sampleUrl);
            if (info) {
                loadVideo(info.id, {
                    isDemo: false,
                    isShortsHint: info.isShortsHint,
                    isLiveHint: info.isLiveHint
                });
            }
        });
    });

    els.crop16x9Toggle.addEventListener('change', renderHeroPreview);
    els.safeZoneToggle.addEventListener('change', () => {
        els.safeZoneOverlay.classList.toggle('hidden', !els.safeZoneToggle.checked);
    });

    els.downloadBtn.addEventListener('click', async () => {
        const variant = PRIMARY_VARIANTS.find((v) => v.id === state.activeVariantId) || PRIMARY_VARIANTS[0];
        const url = variant.url(state.videoId);
        const format = els.exportFormatSelect.value;
        const crop = els.crop16x9Toggle.checked;

        els.downloadBtn.disabled = true;
        const prevText = els.downloadBtn.textContent;
        els.downloadBtn.textContent = 'Processing...';

        try {
            const { blob, ext, width, height } = await createProcessedBlob(url, format, crop);
            const filename = buildFilename(variant.id, width, height, ext);
            triggerBlobDownload(blob, filename);
            showToast(`Saved ${filename}`, 'success');
        } catch (err) {
            console.error(err);
            window.open(url, '_blank', 'noopener,noreferrer');
            showToast('Opened image in new tab (direct download blocked).');
        } finally {
            els.downloadBtn.disabled = false;
            els.downloadBtn.textContent = prevText;
        }
    });

    els.copyImageBtn.addEventListener('click', async () => {
        if (typeof ClipboardItem === 'undefined' || !navigator.clipboard || !navigator.clipboard.write) {
            showToast('Direct image copy is not supported in this browser.', 'error');
            return;
        }
        const variant = PRIMARY_VARIANTS.find((v) => v.id === state.activeVariantId) || PRIMARY_VARIANTS[0];
        const url = variant.url(state.videoId);
        try {
            const { blob } = await createProcessedBlob(url, 'png', els.crop16x9Toggle.checked);
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            showToast('Copied image to clipboard!', 'success');
        } catch (_) {
            showToast('Could not copy image to clipboard.', 'error');
        }
    });

    els.copyUrlBtn.addEventListener('click', async () => {
        const variant = PRIMARY_VARIANTS.find((v) => v.id === state.activeVariantId) || PRIMARY_VARIANTS[0];
        const url = variant.url(state.videoId);
        try {
            await navigator.clipboard.writeText(url);
            showToast('Copied direct thumbnail URL!', 'success');
        } catch (_) {
            showToast('Could not copy URL.', 'error');
        }
    });

    // Preview & Lightbox Modal
    els.previewImg.addEventListener('click', () => {
        const variant = PRIMARY_VARIANTS.find((v) => v.id === state.activeVariantId) || PRIMARY_VARIANTS[0];
        const probe = state.probeResults.get(variant.id);
        const w = els.previewImg.naturalWidth || (probe && probe.width) || '';
        const h = els.previewImg.naturalHeight || (probe && probe.height) || '';
        const meta = w && h ? `${w} × ${h} · ${variant.label}` : variant.label;
        openLightbox(els.previewImg.src, meta, buildFilename(variant.id, w, h, variant.ext));
    });

    els.lightboxCloseBtn.addEventListener('click', closeLightbox);
    els.lightboxModal.addEventListener('click', (e) => {
        if (e.target === els.lightboxModal) closeLightbox();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !els.lightboxModal.classList.contains('hidden')) {
            closeLightbox();
        }
    });
    els.lightboxDownloadBtn.addEventListener('click', async () => {
        if (!state.lightboxTargetUrl) return;
        try {
            const res = await fetch(state.lightboxTargetUrl);
            const blob = await res.blob();
            triggerBlobDownload(blob, state.lightboxFilename || 'thumbnail.jpg');
            showToast('Downloaded image!', 'success');
        } catch (_) {
            window.open(state.lightboxTargetUrl, '_blank', 'noopener,noreferrer');
        }
    });

    // Mockup controls
    els.mockupDarkBtn.addEventListener('click', () => {
        state.mockupTheme = 'dark';
        els.mockupDarkBtn.classList.add('active');
        els.mockupLightBtn.classList.remove('active');
        renderMockup();
    });
    els.mockupLightBtn.addEventListener('click', () => {
        state.mockupTheme = 'light';
        els.mockupLightBtn.classList.add('active');
        els.mockupDarkBtn.classList.remove('active');
        renderMockup();
    });
    els.mockupLayoutGridBtn.addEventListener('click', () => {
        state.mockupLayout = 'grid';
        els.mockupLayoutGridBtn.classList.add('active');
        els.mockupLayoutSidebarBtn.classList.remove('active');
        renderMockup();
    });
    els.mockupLayoutSidebarBtn.addEventListener('click', () => {
        state.mockupLayout = 'sidebar';
        els.mockupLayoutSidebarBtn.classList.add('active');
        els.mockupLayoutGridBtn.classList.remove('active');
        renderMockup();
    });
    els.mockupTitleInput.addEventListener('input', renderMockup);
    els.mockupDurationInput.addEventListener('input', renderMockup);

    // Batch controls
    els.batchGrabBtn.addEventListener('click', runBatchExtract);
    els.batchZipBtn.addEventListener('click', downloadBatchZip);

    // History clear
    els.clearHistoryBtn.addEventListener('click', () => {
        try {
            localStorage.removeItem(HISTORY_KEY);
        } catch (_) { /* ignore */ }
        renderHistory();
        showToast('Cleared local history');
    });

    // Initial boot: support ?v= or ?url= deep-links
    (function init() {
        renderHistory();
        const params = new URLSearchParams(window.location.search);
        const queryTarget = params.get('v') || params.get('url');
        const info = queryTarget ? extractVideoInfo(queryTarget) : null;
        if (info) {
            els.urlInput.value = queryTarget;
            syncClearBtn();
            loadVideo(info.id, {
                isDemo: false,
                isShortsHint: info.isShortsHint,
                isLiveHint: info.isLiveHint
            });
        } else {
            loadVideo(DEFAULT_DEMO_ID, { isDemo: true });
        }
    })();
})(typeof globalThis !== 'undefined' ? globalThis : window);
