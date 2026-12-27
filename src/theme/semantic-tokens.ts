export const semanticTokens = {
  colors: {
    photo: {
      controlBg: { value: 'rgba(14, 16, 20, 0.70)' },
      controlHover: { value: 'rgba(14, 16, 20, 0.85)' },
      controlFg: { value: '{colors.neutral.50}' },
      controlInk: { value: '{colors.neutral.950}' },
    },
    bg: {
      DEFAULT: {
        value: { base: '{colors.harbour.paper.light}', _dark: '{colors.harbour.paper.dark}' },
      },
      canvas: {
        value: { base: '{colors.harbour.paper.light}', _dark: '{colors.harbour.paper.dark}' },
      },
      surface: {
        value: { base: '{colors.harbour.surface.light}', _dark: '{colors.harbour.surface.dark}' },
      },
      panel: {
        value: { base: '{colors.harbour.surface.light}', _dark: '{colors.harbour.surface.dark}' },
      },
      sidebar: {
        value: { base: '{colors.harbour.sidebar.light}', _dark: '{colors.harbour.sidebar.dark}' },
      },
      toolbar: {
        value: { base: '{colors.harbour.paper.light}', _dark: '{colors.harbour.paper.dark}' },
      },
      input: {
        value: { base: '{colors.harbour.paper.light}', _dark: '{colors.harbour.paper.dark}' },
      },
      hover: {
        value: { base: '{colors.harbour.blue.light}', _dark: '{colors.harbour.blue.dark}' },
      },
      navigation: {
        value: { base: '{colors.harbour.blue.light}', _dark: '{colors.harbour.blue.dark}' },
      },
      subtle: {
        value: { base: '{colors.harbour.surface.light}', _dark: '{colors.harbour.surface.dark}' },
      },
      elevated: {
        value: { base: '{colors.harbour.paper.light}', _dark: '{colors.harbour.paper.dark}' },
      },
    },
    fg: {
      error: { value: '{colors.danger.fg}' },
      DEFAULT: {
        value: { base: '{colors.harbour.text.light}', _dark: '{colors.harbour.text.dark}' },
      },
      muted: {
        value: {
          base: '{colors.harbour.secondary.light}',
          _dark: '{colors.harbour.secondary.dark}',
        },
      },
      secondary: {
        value: {
          base: '{colors.harbour.secondary.light}',
          _dark: '{colors.harbour.secondary.dark}',
        },
      },
    },
    border: {
      DEFAULT: {
        value: { base: '{colors.harbour.line.light}', _dark: '{colors.harbour.line.dark}' },
      },
      subtle: {
        value: { base: '{colors.harbour.line.light}', _dark: '{colors.harbour.line.dark}' },
      },
      control: {
        value: { base: '{colors.harbour.outline.light}', _dark: '{colors.harbour.outline.dark}' },
      },
      button: {
        value: { base: '{colors.harbour.outline.light}', _dark: '{colors.harbour.outline.dark}' },
      },
    },
    brand: {
      solid: {
        value: { base: '{colors.harbour.action.light}', _dark: '{colors.harbour.action.dark}' },
      },
      hover: {
        value: { base: '{colors.harbour.hover.light}', _dark: '{colors.harbour.hover.dark}' },
      },
      focusRing: {
        value: { base: '{colors.harbour.action.light}', _dark: '{colors.harbour.action.dark}' },
      },
      selected: {
        value: { base: '{colors.harbour.blue.light}', _dark: '{colors.harbour.blue.dark}' },
      },
      contrast: { value: { base: '{colors.harbour.paper.light}', _dark: '{colors.harbour.ink}' } },
    },
    switch: {
      track: {
        value: { base: '{colors.harbour.outline.light}', _dark: '{colors.harbour.outline.dark}' },
      },
      checked: {
        value: { base: '{colors.harbour.action.light}', _dark: '{colors.harbour.action.dark}' },
      },
      thumb: { value: '{colors.neutral.50}' },
      checkedThumb: { value: { base: '{colors.neutral.50}', _dark: '{colors.harbour.ink}' } },
    },
    text: {
      primary: {
        value: { base: '{colors.harbour.text.light}', _dark: '{colors.harbour.text.dark}' },
      },
      muted: {
        value: {
          base: '{colors.harbour.secondary.light}',
          _dark: '{colors.harbour.secondary.dark}',
        },
      },
    },
    accent: {
      solid: {
        value: { base: '{colors.harbour.action.light}', _dark: '{colors.harbour.action.dark}' },
      },
      subtle: {
        value: { base: '{colors.harbour.blue.light}', _dark: '{colors.harbour.blue.dark}' },
      },
    },
    mint: {
      subtle: {
        value: { base: '{colors.harbour.mint.light}', _dark: '{colors.harbour.mint.dark}' },
      },
      fg: { value: { base: '{colors.harbour.green.light}', _dark: '{colors.harbour.green.dark}' } },
    },
    lavender: {
      subtle: {
        value: { base: '{colors.harbour.lavender.light}', _dark: '{colors.harbour.lavender.dark}' },
      },
      fg: {
        value: { base: '{colors.harbour.purple.light}', _dark: '{colors.harbour.purple.dark}' },
      },
    },
    amber: {
      subtle: {
        value: { base: '{colors.harbour.cream.light}', _dark: '{colors.harbour.cream.dark}' },
      },
      fg: { value: { base: '{colors.harbour.amber.light}', _dark: '{colors.harbour.amber.dark}' } },
    },
    danger: {
      bg: { value: { base: '{colors.harbour.blush.light}', _dark: '{colors.harbour.blush.dark}' } },
      fg: { value: { base: '{colors.harbour.error.light}', _dark: '{colors.harbour.error.dark}' } },
    },
  },
};
