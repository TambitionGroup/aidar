/* Aidar UX mockups - design tokens (single source for CSS variables, the specification tables and the contrast report).
   Synthetic design artefact. No real personal data. */
(function (A) {
  var SERIF = 'ui-serif, "New York", "Iowan Old Style", "Palatino Linotype", Palatino, Charter, "Bitstream Charter", "Songti SC", "Noto Serif CJK SC", Georgia, serif';
  var SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "WenQuanYi Zen Hei", "Noto Sans CJK SC", system-ui, sans-serif';

  A.tokens = {
    fonts: { serif: SERIF, sans: SANS },

    /* Three independent art directions. Same data, density and actions in each (BRD UX-01, VIS-06). */
    themes: {
      classical: {
        label: 'Classical Heritage', labelZh: '古典传承',
        brand: '#163C34', brand2: '#21544A', onBrand: '#F4EBDD', onBrand2: '#C7D5CE', accent: '#D8BE89',
        bg: '#F4EBDD', panel: '#FCF8F0', panel2: '#EDE2CF',
        ink: '#1C2B27', ink2: '#4E5D57', accentInk: '#735419',
        line: '#DACDB5', line2: '#8F7B4A',
        radius: '14px', radiusS: '8px', fontHead: SERIF, fontFig: SERIF, headWeight: '600'
      },
      grace: {
        label: 'Grace & Light', labelZh: '恩典之光',
        brand: '#263D63', brand2: '#34507F', onBrand: '#FFF9EB', onBrand2: '#CBD5E6', accent: '#E6C17A',
        bg: '#FFF9EB', panel: '#FFFDF6', panel2: '#F3EAD3',
        ink: '#1E2A40', ink2: '#4F5B73', accentInk: '#76560F',
        line: '#E6DABD', line2: '#957F45',
        radius: '18px', radiusS: '10px', fontHead: SERIF, fontFig: SERIF, headWeight: '600'
      },
      winter: {
        label: 'Toronto Winter', labelZh: '多伦多冬日',
        brand: '#244963', brand2: '#2F5D7D', onBrand: '#F2F8FD', onBrand2: '#C6D9E6', accent: '#A5CEE6',
        bg: '#F2F8FD', panel: '#FFFFFF', panel2: '#E1EDF6',
        ink: '#16293A', ink2: '#465B6D', accentInk: '#1F5A82',
        line: '#CADCE9', line2: '#5F89A4',
        radius: '12px', radiusS: '6px', fontHead: SANS, fontFig: SANS, headWeight: '650'
      }
    },

    /* Density changes spacing and optional second lines only. It never changes a font size (BRD VIS-01, VIS-02). */
    densities: {
      compact: { label: 'Compact', row: '44px', gap: '8px', pad: '10px', sec: '14px', cell: '50px', sub: 'none' },
      standard: { label: 'Standard', row: '48px', gap: '10px', pad: '12px', sec: '18px', cell: '54px', sub: 'block' },
      comfortable: { label: 'Comfortable', row: '52px', gap: '12px', pad: '14px', sec: '22px', cell: '58px', sub: 'block' }
    },

    /* Status language: text + shape + colour. Identical in all themes (BRD VIS-05, VIS-06, NUM-02). */
    status: {
      overdue: { fg: '#9E2A21', bg: '#F8DDD6', bd: '#D9897E', icon: 'tri', label: 'Overdue' },
      due: { fg: '#784700', bg: '#F7E4BF', bd: '#D9B25E', icon: 'clock', label: 'Due today' },
      waiting: { fg: '#24507E', bg: '#DCE8F5', bd: '#8FB0D3', icon: 'hourglass', label: 'Waiting' },
      approval: { fg: '#5A3B8C', bg: '#E9E0F5', bd: '#B39ADB', icon: 'shield', label: 'Approval needed' },
      pending: { fg: '#5A3B8C', bg: '#E9E0F5', bd: '#B39ADB', icon: 'dots', label: 'Pending' },
      ok: { fg: '#1D6A3A', bg: '#DBEEDF', bd: '#86BE98', icon: 'check', label: 'Verified' },
      proposed: { fg: '#24507E', bg: '#DCE8F5', bd: '#8FB0D3', icon: 'diamond', label: 'Proposed' },
      unknown: { fg: '#4A514E', bg: '#E6E3DC', bd: '#A9A69E', icon: 'unknown', label: 'Unknown' },
      stale: { fg: '#4A514E', bg: '#E6E3DC', bd: '#A9A69E', icon: 'stale', label: 'Stale' },
      partial: { fg: '#784700', bg: '#F7E4BF', bd: '#D9B25E', icon: 'half', label: 'Partial' },
      unavailable: { fg: '#4A514E', bg: '#E6E3DC', bd: '#A9A69E', icon: 'slash', label: 'Unavailable' },
      failed: { fg: '#9E2A21', bg: '#F8DDD6', bd: '#D9897E', icon: 'xoct', label: 'Failed' },
      info: { fg: '#4A514E', bg: '#E6E3DC', bd: '#A9A69E', icon: 'dot', label: '' }
    },

    /* Chart series. Validated with the palette validator on all three panel surfaces (all pairs, light mode):
       CVD separation, normal-vision floor and 3:1 contrast pass. Status colours above are reserved and never reused as a series. */
    series: ['#2370CD', '#D9601C', '#00997B'],
    ramp: ['#CCE3FD', '#84B9F3', '#338CED', '#1B64BE', '#0E3D7E'],
    refBand: '#8A9099'
  };

  /* Inline custom properties for one theme + density, used by index.html at run time and by the artboard exporter. */
  A.tokenVars = function (theme, density) {
    var t = A.tokens.themes[theme] || A.tokens.themes.classical;
    var d = A.tokens.densities[density] || A.tokens.densities.standard;
    var v = {
      '--brand': t.brand, '--brand2': t.brand2, '--on-brand': t.onBrand, '--on-brand2': t.onBrand2, '--accent': t.accent,
      '--bg': t.bg, '--panel': t.panel, '--panel2': t.panel2, '--ink': t.ink, '--ink2': t.ink2, '--accent-ink': t.accentInk,
      '--line': t.line, '--line2': t.line2, '--radius': t.radius, '--radius-s': t.radiusS,
      '--font-head': t.fontHead, '--font-fig': t.fontFig, '--head-weight': t.headWeight, '--font-sans': A.tokens.fonts.sans,
      '--row': d.row, '--gap': d.gap, '--pad': d.pad, '--sec': d.sec, '--cell': d.cell, '--sub': d.sub,
      '--s1': A.tokens.series[0], '--s2': A.tokens.series[1], '--s3': A.tokens.series[2], '--ref': A.tokens.refBand
    };
    Object.keys(A.tokens.status).forEach(function (k) {
      var s = A.tokens.status[k];
      v['--st-' + k + '-fg'] = s.fg; v['--st-' + k + '-bg'] = s.bg; v['--st-' + k + '-bd'] = s.bd;
    });
    return v;
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
