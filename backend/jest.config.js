/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  maxWorkers: 2,
  workerIdleMemoryLimit: '300MB',
  transform: {
    '^.+\\.[tj]sx?$': ['ts-jest', {
      tsconfig: 'tsconfig.json',
      isolatedModules: true,
    }],
  },
  transformIgnorePatterns: [
    'node_modules/(?!(better-auth)/)'
  ],
  moduleNameMapper: {
    '^better-auth$': '<rootDir>/tests/__mocks__/better-auth.ts',
    '^better-auth/adapters/drizzle$': '<rootDir>/tests/__mocks__/better-auth-drizzle.ts',
    '^better-auth/api$': '<rootDir>/tests/__mocks__/better-auth-api.ts',
    '^better-auth/plugins$': '<rootDir>/tests/__mocks__/better-auth-plugins.ts',
    '^better-auth/node$': '<rootDir>/tests/__mocks__/better-auth-node.ts',
    '^@better-auth/oauth-provider$': '<rootDir>/tests/__mocks__/oauth-provider.ts',
    '^jose$': '<rootDir>/tests/__mocks__/jose.ts'
  },
  testMatch: ['**/?(*.)+(spec|test).ts'],
  moduleFileExtensions: ['ts', 'js', 'json', 'node', 'mjs'],
  clearMocks: true,
};
