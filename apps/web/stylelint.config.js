export default {
  rules: {
    'at-rule-no-unknown': true,
    'block-no-empty': true,
    'color-no-invalid-hex': true,
    'declaration-block-no-duplicate-properties': true,
    'declaration-block-no-duplicate-custom-properties': true,
    'declaration-property-value-no-unknown': true,
    'declaration-block-no-shorthand-property-overrides': true,
    'function-no-unknown': true,
    'max-nesting-depth': 2,
    'media-feature-name-no-unknown': true,
    'property-no-unknown': true,
    'selector-max-compound-selectors': 3,
    'selector-pseudo-class-no-unknown': true,
    'selector-pseudo-element-no-unknown': true,
    'unit-no-unknown': true,
  },
  overrides: [
    {
      files: ['**/*.module.css'],
      rules: { 'selector-class-pattern': '^[a-z][a-zA-Z0-9]*$' },
    },
  ],
}
