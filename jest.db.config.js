/** Database tests: real Postgres via PGlite with the Supabase migrations applied. */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/supabase/tests/**/*.test.ts'],
  transform: { '^.+\\.tsx?$': ['babel-jest', { presets: [['babel-preset-expo', { jsxImportSource: 'react' }]] }] },
  transformIgnorePatterns: ['/node_modules/(?!@electric-sql)'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testTimeout: 60000,
};
