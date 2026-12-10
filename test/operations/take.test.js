const { beforeEach, describe, test } = require("node:test")
const assert = require("node:assert/strict")

const { argumentsOf, mockCalls, mockModule, resetMocks } = require("../helpers/mockModule")

const joukko = mockModule(require.resolve("../../src/utils/joukko"), [
  "abort",
  "askBranchFromExisting",
  "checkJoukkoFile",
  "checkoutUpToDateBranch",
  "createJoukkoBranchFile",
  "preCheckForTakeOk",
  "readJoukkoFileBranch",
])
const logger = mockModule(require.resolve("../../src/utils/log"), [
  "log",
  "logError",
])

const { take } = require("../../src/operations/take")

const TAKEN = "Mob Programming - Reins successfully taken with joukko."

describe("take", () => {
  beforeEach(() => {
    resetMocks(joukko, logger)
    joukko.abort.mock.mockImplementation(() => "aborted")
    joukko.preCheckForTakeOk.mock.mockImplementation(async () => true)
    joukko.readJoukkoFileBranch.mock.mockImplementation(async () => "my-branch")
    joukko.askBranchFromExisting.mock.mockImplementation(async () => "my-branch")
  })

  test("aborts when the precheck fails", async () => {
    joukko.preCheckForTakeOk.mock.mockImplementation(async () => false)

    const result = await take()

    assert.equal(result, "aborted")
    assert.equal(joukko.checkoutUpToDateBranch.mock.callCount(), 0)
  })

  test("logs the error and aborts when the branch checkout throws", async () => {
    joukko.checkJoukkoFile.mock.mockImplementation(async () => true)
    joukko.checkoutUpToDateBranch.mock.mockImplementation(() => { throw "checkout error" })

    const result = await take()

    assert.equal(result, "aborted")
    assert.deepEqual(argumentsOf(logger.logError).at(-1), ["checkout error"])
  })

  test("takes the reins on the branch from the joukko file", async () => {
    joukko.checkJoukkoFile.mock.mockImplementation(async () => true)

    const result = await take()

    assert.equal(result, TAKEN)
    assert.deepEqual(argumentsOf(joukko.checkoutUpToDateBranch), [["my-branch", false]])
    assert.equal(joukko.createJoukkoBranchFile.mock.callCount(), 0)
  })

  test("takes the reins and creates the joukko file when the branch has none after checkout", async () => {
    mockCalls(joukko.checkJoukkoFile, async () => true, async () => false)

    const result = await take()

    assert.equal(result, TAKEN)
    assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch"]])
  })

  test("takes the reins on the branch that the user selects when no joukko file exists", async () => {
    mockCalls(joukko.checkJoukkoFile, async () => false, async () => true)

    const result = await take()

    assert.equal(result, TAKEN)
    assert.deepEqual(argumentsOf(joukko.checkoutUpToDateBranch), [["my-branch", true]])
  })
})
