import ts from '@typescript-eslint/eslint-plugin'
import hooks from 'eslint-plugin-react-hooks'
import parser from '@typescript-eslint/parser'

const namedFunctions = [
  {
    selector:
      'FunctionDeclaration[generator=false], VariableDeclarator > FunctionExpression.init[generator=false]',
    message: 'Use a const arrow for a named function.',
  },
  {
    selector:
      'VariableDeclaration[kind!="const"] > VariableDeclarator > ArrowFunctionExpression.init',
    message: 'Bind named arrows with const.',
  },
]

export default [
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}', 'preview/**/*.ts', '*.config.ts'],
    languageOptions: { parser, parserOptions: { projectService: true } },
    plugins: { '@typescript-eslint': ts, 'react-hooks': hooks },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-floating-promises': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-restricted-syntax': ['error', ...namedFunctions],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...namedFunctions,
        {
          selector:
            ':matches(Program, ExportNamedDeclaration) > VariableDeclaration[kind="const"] > ' +
            'VariableDeclarator[id.name!=/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/]' +
            ':matches([init.value=type(number)], [init.expression.value=type(number)], ' +
            '[init.argument.value=type(number)], ' +
            '[init.left.value=type(number)][init.right.value=type(number)])',
          message: 'Use UPPER_SNAKE_CASE for fixed module-level numeric configuration.',
        },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.{ts,tsx}'],
    rules: {
      curly: ['error', 'all'],
      'no-nested-ternary': 'error',
      'no-fallthrough': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
    },
  },
]
