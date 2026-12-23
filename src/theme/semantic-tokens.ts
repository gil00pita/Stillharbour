export const semanticTokens = {
  colors: {
    // Scoped by the Utilities workspace. Other workspaces retain the neutral palette.
    utility: {
      paper: { value: { base: '#ffffff', _dark: '#141923' } },
      sidebar: { value: { base: '#f7f9fe', _dark: '#10151e' } },
      surface: { value: { base: '#f3f6fc', _dark: '#1c2330' } },
      line: { value: { base: '#e0e6f0', _dark: '#313d50' } },
      text: { value: { base: '#1c2331', _dark: '#f1f5ff' } },
      secondary: { value: { base: '#52627b', _dark: '#b4c2d9' } },
      action: { value: { base: '#195ed9', _dark: '#94baff' } },
      hover: { value: { base: '#144db6', _dark: '#bad2ff' } },
      onAction: { value: { base: '#ffffff', _dark: '#101d37' } },
      blue: { value: { base: '#e9f2ff', _dark: '#1b3152' } },
      mint: { value: { base: '#e9f8f3', _dark: '#183831' } },
      green: { value: { base: '#087755', _dark: '#69dfb8' } },
      lavender: { value: { base: '#f1efff', _dark: '#30294c' } },
      purple: { value: { base: '#6547c9', _dark: '#c4adff' } },
      cream: { value: { base: '#fff6e7', _dark: '#3d3022' } },
      amber: { value: { base: '#a25304', _dark: '#ffc278' } },
    },
    photo: {
      controlBg: { value: 'rgba(14, 16, 20, 0.70)' },
      controlHover: { value: 'rgba(14, 16, 20, 0.85)' },
      controlFg: { value: '{colors.neutral.50}' },
      controlInk: { value: '{colors.neutral.950}' },
    },
    bg: {
      DEFAULT: {
        value: {
          base: '{colors.neutral.50}',
          _dark: '{colors.neutral.900}',
        },
      },
      canvas: {
        value: {
          base: '{colors.neutral.50}',
          _dark: '{colors.neutral.900}',
        },
      },
      surface: {
        value: {
          base: '{colors.neutral.100}',
          _dark: '{colors.neutral.850}',
        },
      },
      panel: {
        value: {
          base: '{colors.neutral.100}',
          _dark: '{colors.neutral.850}',
        },
      },
      sidebar: {
        value: {
          base: '{colors.neutral.100}',
          _dark: '{colors.neutral.950}',
        },
      },
      toolbar: {
        value: {
          base: '{colors.neutral.50}',
          _dark: '{colors.neutral.900}',
        },
      },
      navigation: {
        value: {
          base: '{colors.neutral.150}',
          _dark: '{colors.neutral.700}',
        },
      },
      input: {
        value: {
          base: '{colors.neutral.100}',
          _dark: '{colors.neutral.900}',
        },
      },
      hover: {
        value: {
          base: '{colors.neutral.150}',
          _dark: '{colors.neutral.700}',
        },
      },
      subtle: {
        value: {
          base: '{colors.neutral.150}',
          _dark: '{colors.neutral.800}',
        },
      },
      elevated: {
        value: {
          base: 'rgba(248, 248, 250, 0.94)',
          _dark: 'rgba(25, 28, 35, 0.94)',
        },
      },
    },
    fg: {
      DEFAULT: {
        value: {
          base: '{colors.neutral.900}',
          _dark: '{colors.neutral.100}',
        },
      },
      muted: {
        value: {
          base: '{colors.neutral.500}',
          _dark: '{colors.neutral.400}',
        },
      },
      secondary: {
        value: {
          base: '{colors.neutral.600}',
          _dark: '{colors.neutral.300}',
        },
      },
    },
    border: {
      DEFAULT: {
        value: {
          base: '{colors.neutral.200}',
          _dark: '{colors.neutral.700}',
        },
      },
      subtle: {
        value: {
          base: '{colors.neutral.150}',
          _dark: '{colors.neutral.800}',
        },
      },
      control: {
        value: {
          base: '{colors.neutral.300}',
          _dark: '{colors.neutral.600}',
        },
      },
      button: {
        value: {
          base: '{colors.neutral.300}',
          _dark: '{colors.neutral.600}',
        },
      },
    },
    brand: {
      solid: {
        value: {
          base: '{colors.neutral.800}',
          _dark: '{colors.neutral.200}',
        },
      },
      contrast: {
        value: {
          base: '{colors.neutral.50}',
          _dark: '{colors.neutral.950}',
        },
      },
      hover: {
        value: {
          base: '{colors.neutral.700}',
          _dark: '{colors.neutral.100}',
        },
      },
      focusRing: {
        value: {
          base: '{colors.neutral.600}',
          _dark: '{colors.neutral.300}',
        },
      },
      selected: {
        value: {
          base: '{colors.neutral.150}',
          _dark: '{colors.neutral.700}',
        },
      },
    },
    switch: {
      track: { value: { base: '{colors.neutral.300}', _dark: '{colors.neutral.600}' } },
      checked: { value: { base: '{colors.neutral.600}', _dark: '{colors.neutral.300}' } },
      thumb: { value: '{colors.neutral.50}' },
      checkedThumb: { value: { base: '{colors.neutral.50}', _dark: '{colors.neutral.850}' } },
    },
    text: {
      primary: {
        value: {
          base: '{colors.neutral.900}',
          _dark: '{colors.neutral.100}',
        },
      },
      muted: {
        value: {
          base: '{colors.neutral.500}',
          _dark: '{colors.neutral.400}',
        },
      },
    },
    accent: {
      solid: {
        value: {
          base: '{colors.neutral.800}',
          _dark: '{colors.neutral.200}',
        },
      },
      subtle: {
        value: {
          base: '{colors.neutral.150}',
          _dark: '{colors.neutral.700}',
        },
      },
    },
    danger: {
      fg: {
        value: {
          base: '{colors.neutral.900}',
          _dark: '{colors.neutral.100}',
        },
      },
      bg: {
        value: {
          base: '{colors.neutral.150}',
          _dark: '{colors.neutral.800}',
        },
      },
    },
  },
};
