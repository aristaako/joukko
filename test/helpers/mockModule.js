const Module = require("node:module")
const { mock } = require("node:test")

// Replaces a CommonJS module with mock functions through the require cache.
// Call it before the code under test is required: code that destructures
// require() at load time keeps the functions it got then.
// modulePath must be absolute, for example require.resolve("../../src/utils/log").
// Returns the mock exports, one mock.fn() for each name in exportNames.
const mockModule = (modulePath, exportNames) => {
  const exports = Object.fromEntries(exportNames.map(name => [name, mock.fn()]))
  const fakeModule = new Module(modulePath)
  fakeModule.filename = modulePath
  fakeModule.loaded = true
  fakeModule.exports = exports
  require.cache[modulePath] = fakeModule
  return exports
}

// Clears the recorded calls and makes every mock return undefined.
const resetMocks = (...mockGroups) => {
  mockGroups.flatMap(Object.values).forEach(mockFunction => {
    mockFunction.mock.resetCalls()
    mockFunction.mock.mockImplementation(() => undefined)
  })
}

// Runs the implementations in call order: the first call runs the first one.
// Calls after the last implementation return undefined.
// Use it instead of mockImplementationOnce(), which targets one call index
// and so replaces an earlier queued implementation.
const mockCalls = (mockFunction, ...implementations) => {
  let callIndex = 0
  mockFunction.mock.mockImplementation((...args) => implementations[callIndex++]?.(...args))
}

const argumentsOf = mockFunction => mockFunction.mock.calls.map(call => call.arguments)

module.exports = {
  argumentsOf,
  mockCalls,
  mockModule,
  resetMocks,
}
