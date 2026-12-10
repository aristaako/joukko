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
  "checkJoukkoFile",
  "createJoukkoBranchFile",
  "preCheckForFinishAndPassOk",
  "pushToBranch",
  "readJoukkoFileBranch",
  "removeJoukkoBranchFile",
])
const logger = mockModule(require.resolve("../../src/utils/log"), [
  "log",
  "logError",
  "logWarning",
])

const { finish } = require("../../src/operations/finish")

const FINISHED = "Mob programming session finished with joukko."
const pushError = () => { throw "push error" }

// The user answers the confirmation questions in this order, when they are asked:
// 1. amend the previous commit, 2. force push.
const answerConfirmations = (...answers) => {
  mockCalls(joukko.askUserConfirmation, ...answers.map(answer => async () => answer))
}

describe("finish", () => {
  beforeEach(() => {
    resetMocks(git, joukko, logger)
    joukko.abort.mock.mockImplementation(() => "aborted")
    joukko.preCheckForFinishAndPassOk.mock.mockImplementation(async () => true)
    joukko.readJoukkoFileBranch.mock.mockImplementation(async () => "my-branch")
    joukko.askUserInput.mock.mockImplementation(async () => "My new commit message")
    joukko.checkJoukkoFile.mock.mockImplementation(async () => false)
    git.getPreviousCommitMessage.mock.mockImplementation(async () => "My commit message")
    git.hasChanges.mock.mockImplementation(async () => true)
    git.hasUntracked.mock.mockImplementation(async () => false)
  })

  test("aborts when the precheck fails", async () => {
    joukko.preCheckForFinishAndPassOk.mock.mockImplementation(async () => false)

    const result = await finish()

    assert.equal(result, "aborted")
    assert.equal(joukko.removeJoukkoBranchFile.mock.callCount(), 0)
  })

  test("keeps the joukko file and aborts when the joukko file removal throws", async () => {
    answerConfirmations(false)
    joukko.removeJoukkoBranchFile.mock.mockImplementation(() => { throw "remove error" })
    joukko.checkJoukkoFile.mock.mockImplementation(async () => true)

    const result = await finish()

    assert.equal(result, "aborted")
    assert.equal(joukko.createJoukkoBranchFile.mock.callCount(), 0)
  })

  test("recreates the joukko file and aborts when the amend throws", async () => {
    answerConfirmations(true)
    git.amendCommit.mock.mockImplementation(() => { throw "amend error" })

    const result = await finish()

    assert.equal(result, "aborted")
    assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch", true]])
  })

  test("recreates the joukko file and aborts when the force push after the amend fails", async () => {
    answerConfirmations(true)
    joukko.pushToBranch.mock.mockImplementation(pushError)

    const result = await finish()

    assert.equal(result, "aborted")
    assert.deepEqual(argumentsOf(joukko.pushToBranch), [["my-branch", ["--force"]]])
    assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch", true]])
  })

  test("undoes the new commit, recreates the joukko file and aborts when the push fails and the user declines a force push", async () => {
    answerConfirmations(false, false)
    mockCalls(joukko.pushToBranch, pushError)

    const result = await finish()

    assert.equal(result, "aborted")
    assert.equal(git.undoLatestCommit.mock.callCount(), 1)
    assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch", true]])
  })

  test("undoes the new commit, recreates the joukko file and aborts when the push and the force push fail", async () => {
    answerConfirmations(false, true)
    mockCalls(joukko.pushToBranch, pushError, pushError)

    const result = await finish()

    assert.equal(result, "aborted")
    assert.equal(git.undoLatestCommit.mock.callCount(), 1)
    assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch", true]])
  })

  test("removes the joukko file and finishes with a new commit", async () => {
    answerConfirmations(false)

    const result = await finish()

    assert.equal(result, FINISHED)
    assert.equal(joukko.removeJoukkoBranchFile.mock.callCount(), 1)
    assert.deepEqual(argumentsOf(git.createCommit), [["My new commit message"]])
    assert.deepEqual(argumentsOf(joukko.pushToBranch), [["my-branch"]])
  })

  test("removes the joukko file and finishes with an amend and a force push", async () => {
    answerConfirmations(true)

    const result = await finish()

    assert.equal(result, FINISHED)
    assert.equal(joukko.removeJoukkoBranchFile.mock.callCount(), 1)
    assert.equal(git.amendCommit.mock.callCount(), 1)
    assert.deepEqual(argumentsOf(joukko.pushToBranch), [["my-branch", ["--force"]]])
  })

  test("finishes with a force push when the push of the new commit fails", async () => {
    answerConfirmations(false, true)
    mockCalls(joukko.pushToBranch, pushError, () => undefined)

    const result = await finish()

    assert.equal(result, FINISHED)
    assert.deepEqual(argumentsOf(joukko.pushToBranch), [["my-branch"], ["my-branch", ["--force"]]])
    assert.equal(git.undoLatestCommit.mock.callCount(), 0)
  })

  test("finishes and asks to amend the joukko file removal when there are no changes", async () => {
    git.hasChanges.mock.mockImplementation(async () => false)
    answerConfirmations(true)

    const result = await finish()

    assert.equal(result, FINISHED)
    assert.deepEqual(argumentsOf(joukko.askUserConfirmation), [["Would you like to amend joukko file removal to the previous commit?"]])
  })
})
