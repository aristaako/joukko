const { beforeEach, describe, test } = require("node:test")
const assert = require("node:assert/strict")

const { argumentsOf, mockCalls, mockModule, resetMocks } = require("../helpers/mockModule")

const git = mockModule(require.resolve("../../src/utils/git"), [
  "addAllFiles",
  "amendCommit",
  "createCommit",
  "getPreviousCommitMessage",
  "hasChanges",
  "hasUntracked",
  "undoLatestCommit",
])
const joukko = mockModule(require.resolve("../../src/utils/joukko"), [
  "abort",
  "askUserConfirmation",
  "askUserInput",
  "preCheckForFinishAndPassOk",
  "pushToMobBranch",
])
const logger = mockModule(require.resolve("../../src/utils/log"), [
  "log",
  "logError",
  "logWarning",
])

const { pass } = require("../../src/operations/pass")

const PASSED = "Mob programming torch passed with joukko."
const pushError = () => { throw "push error" }

// The user answers the confirmation questions in this order, when they are asked:
// 1. pass without changes, 2. amend the previous commit, 3. force push.
const answerConfirmations = (...answers) => {
  mockCalls(joukko.askUserConfirmation, ...answers.map(answer => async () => answer))
}

describe("pass", () => {
  beforeEach(() => {
    resetMocks(git, joukko, logger)
    joukko.abort.mock.mockImplementation(() => "aborted")
    joukko.preCheckForFinishAndPassOk.mock.mockImplementation(async () => true)
    joukko.askUserInput.mock.mockImplementation(async () => "My new commit message")
    git.hasChanges.mock.mockImplementation(async () => true)
    git.hasUntracked.mock.mockImplementation(async () => false)
    git.getPreviousCommitMessage.mock.mockImplementation(async () => "My old commit message")
  })

  test("aborts when the precheck fails", async () => {
    joukko.preCheckForFinishAndPassOk.mock.mockImplementation(async () => false)

    const result = await pass()

    assert.equal(result, "aborted")
    assert.equal(joukko.pushToMobBranch.mock.callCount(), 0)
  })

  test("aborts when there are no changes and the user does not confirm the pass", async () => {
    git.hasChanges.mock.mockImplementation(async () => false)
    answerConfirmations(false)

    const result = await pass()

    assert.equal(result, "aborted")
    assert.equal(git.addAllFiles.mock.callCount(), 0)
  })

  test("logs the error and aborts when staging fails before the amend", async () => {
    answerConfirmations(true)
    git.addAllFiles.mock.mockImplementation(() => { throw "staging error" })

    const result = await pass()

    assert.equal(result, "aborted")
    assert.deepEqual(argumentsOf(logger.logError).at(-1), ["staging error"])
    assert.equal(git.amendCommit.mock.callCount(), 0)
  })

  test("undoes the new commit and aborts when the push fails and the user declines a force push", async () => {
    answerConfirmations(false, false)
    mockCalls(joukko.pushToMobBranch, pushError)

    const result = await pass()

    assert.equal(result, "aborted")
    assert.equal(git.undoLatestCommit.mock.callCount(), 1)
    assert.equal(joukko.pushToMobBranch.mock.callCount(), 1)
  })

  test("undoes the new commit and aborts when the push and the force push fail", async () => {
    answerConfirmations(false, true)
    mockCalls(joukko.pushToMobBranch, pushError, pushError)

    const result = await pass()

    assert.equal(result, "aborted")
    assert.equal(git.undoLatestCommit.mock.callCount(), 1)
    assert.deepEqual(argumentsOf(joukko.pushToMobBranch), [[], [["--force"]]])
  })

  test("passes with a new commit when there are no changes and the user confirms the pass", async () => {
    git.hasChanges.mock.mockImplementation(async () => false)
    answerConfirmations(true, false)

    const result = await pass()

    assert.equal(result, PASSED)
    assert.deepEqual(argumentsOf(git.createCommit), [["My new commit message"]])
    assert.deepEqual(argumentsOf(joukko.pushToMobBranch), [[]])
  })

  test("passes with an amend and a force push when there are no changes and the user confirms the pass", async () => {
    git.hasChanges.mock.mockImplementation(async () => false)
    answerConfirmations(true, true)

    const result = await pass()

    assert.equal(result, PASSED)
    assert.equal(git.amendCommit.mock.callCount(), 1)
    assert.deepEqual(argumentsOf(joukko.pushToMobBranch), [[["--force"]]])
  })

  test("passes with a force push when the push of the new commit fails", async () => {
    answerConfirmations(false, true)
    mockCalls(joukko.pushToMobBranch, pushError, () => undefined)

    const result = await pass()

    assert.equal(result, PASSED)
    assert.deepEqual(argumentsOf(joukko.pushToMobBranch), [[], [["--force"]]])
    assert.equal(git.undoLatestCommit.mock.callCount(), 0)
  })
})
