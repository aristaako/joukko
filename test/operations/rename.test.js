const { beforeEach, describe, test } = require("node:test")
const assert = require("node:assert/strict")

const { argumentsOf, mockModule, resetMocks } = require("../helpers/mockModule")

const joukko = mockModule(require.resolve("../../src/utils/joukko"), [
  "abort",
  "askUserInput",
  "preCheckForRenameOk",
  "renameCurrentJoukkoBranch",
])
const logger = mockModule(require.resolve("../../src/utils/log"), [
  "log",
  "logError",
])

const { rename } = require("../../src/operations/rename")

describe("rename", () => {
  beforeEach(() => {
    resetMocks(joukko, logger)
    joukko.abort.mock.mockImplementation(() => "aborted")
    joukko.preCheckForRenameOk.mock.mockImplementation(async () => true)
    joukko.askUserInput.mock.mockImplementation(async () => "my-improved-branch")
  })

  test("aborts when the precheck fails", async () => {
    joukko.preCheckForRenameOk.mock.mockImplementation(async () => false)

    const result = await rename()

    assert.equal(result, "aborted")
    assert.equal(joukko.renameCurrentJoukkoBranch.mock.callCount(), 0)
  })

  test("logs the error and aborts when the branch rename throws", async () => {
    joukko.renameCurrentJoukkoBranch.mock.mockImplementation(() => { throw "rename error" })

    const result = await rename()

    assert.equal(result, "aborted")
    assert.deepEqual(argumentsOf(logger.logError), [["rename error"]])
  })

  test("renames the branch and logs the new name", async () => {
    await rename()

    assert.deepEqual(argumentsOf(joukko.renameCurrentJoukkoBranch), [["my-improved-branch"]])
    assert.equal(logger.log.mock.calls.at(-1).arguments[0], "Local joukko branch renamed to 'my-improved-branch'.")
  })
})
