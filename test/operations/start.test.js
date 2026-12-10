const { beforeEach, describe, test } = require("node:test")
const assert = require("node:assert/strict")

const { argumentsOf, mockCalls, mockModule, resetMocks } = require("../helpers/mockModule")

const git = mockModule(require.resolve("../../src/utils/git"), [
  "checkIfBranchExists",
  "createCommit",
  "getCurrentBranch",
])
const joukko = mockModule(require.resolve("../../src/utils/joukko"), [
  "abort",
  "addJoukkoFileUnderGit",
  "askBranchFromExisting",
  "askUserConfirmation",
  "askUserForBranchName",
  "askUserInput",
  "changeToBranch",
  "checkJoukkoFile",
  "checkoutNewLocalBranch",
  "checkoutUpToDateBranch",
  "createJoukkoBranchFile",
  "preCheckForStartOk",
  "updateJoukkoBranchFileBranch",
])
const logger = mockModule(require.resolve("../../src/utils/log"), [
  "log",
  "logError",
  "logWarning",
])

const { start } = require("../../src/operations/start")

const STARTED = "Mob programming session started with joukko."
const checkoutError = () => { throw "checkout error" }

// The results of checkJoukkoFile in call order: first the current branch,
// then the branch after the checkout or the base branch.
const joukkoFileFound = (...results) => {
  mockCalls(joukko.checkJoukkoFile, ...results.map(found => async () => found))
}

// The user answers the confirmation questions in this order, when they are asked:
// 1. start on another branch, 2. start on the named branch or update the joukko file.
const answerConfirmations = (...answers) => {
  mockCalls(joukko.askUserConfirmation, ...answers.map(answer => async () => answer))
}

describe("start", () => {
  beforeEach(() => {
    resetMocks(git, joukko, logger)
    joukko.abort.mock.mockImplementation(() => "aborted")
    joukko.preCheckForStartOk.mock.mockImplementation(async () => true)
    joukko.askUserForBranchName.mock.mockImplementation(async () => "my-branch")
    joukko.askBranchFromExisting.mock.mockImplementation(async () => "my-base-branch")
    joukko.askUserInput.mock.mockImplementation(async () => "My commit message")
  })

  test("aborts when the precheck fails", async () => {
    joukko.preCheckForStartOk.mock.mockImplementation(async () => false)

    const result = await start()

    assert.equal(result, "aborted")
    assert.equal(joukko.checkJoukkoFile.mock.callCount(), 0)
  })

  describe("without a joukko file on the current branch", () => {
    test("aborts when the user does not confirm the start", async () => {
      joukkoFileFound(false)
      answerConfirmations(false)

      const result = await start()

      assert.equal(result, "aborted")
      assert.equal(joukko.checkoutUpToDateBranch.mock.callCount(), 0)
    })

    test("aborts when the branch already has a joukko file", async () => {
      joukkoFileFound(false, true)
      answerConfirmations(true)

      const result = await start()

      assert.equal(result, "aborted")
      assert.equal(joukko.createJoukkoBranchFile.mock.callCount(), 0)
    })

    test("logs the error and aborts when the joukko file creation throws", async () => {
      joukkoFileFound(false, false)
      answerConfirmations(true)
      joukko.createJoukkoBranchFile.mock.mockImplementation(() => { throw "create error" })

      const result = await start()

      assert.equal(result, "aborted")
      assert.deepEqual(argumentsOf(logger.logError).at(-1), ["create error"])
    })

    test("starts the session on the branch with a new joukko file and a base commit", async () => {
      joukkoFileFound(false, false)
      answerConfirmations(true)

      const result = await start()

      assert.equal(result, STARTED)
      assert.deepEqual(argumentsOf(joukko.checkoutUpToDateBranch), [["my-branch"]])
      assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch"]])
      assert.deepEqual(argumentsOf(git.createCommit), [["My commit message"]])
    })
  })

  describe("with a joukko file on the current branch", () => {
    test("aborts when the user does not want a session on another branch", async () => {
      joukkoFileFound(true)
      answerConfirmations(false)

      const result = await start()

      assert.equal(result, "aborted")
      assert.equal(joukko.askUserForBranchName.mock.callCount(), 0)
    })

    describe("and an existing branch for the session", () => {
      beforeEach(() => {
        git.checkIfBranchExists.mock.mockImplementation(async () => true)
      })

      test("aborts when the user does not confirm the start", async () => {
        joukkoFileFound(true)
        answerConfirmations(true, false)

        const result = await start()

        assert.equal(result, "aborted")
        assert.equal(joukko.checkoutUpToDateBranch.mock.callCount(), 0)
      })

      test("aborts when the branch already has a joukko file", async () => {
        joukkoFileFound(true, true)
        answerConfirmations(true, true)

        const result = await start()

        assert.equal(result, "aborted")
        assert.equal(joukko.createJoukkoBranchFile.mock.callCount(), 0)
      })

      test("logs the error and aborts when the branch checkout throws", async () => {
        joukkoFileFound(true)
        answerConfirmations(true, true)
        joukko.checkoutUpToDateBranch.mock.mockImplementation(checkoutError)

        const result = await start()

        assert.equal(result, "aborted")
        assert.deepEqual(argumentsOf(logger.logError).at(-1), ["checkout error"])
      })

      test("starts the session on the branch with a new joukko file and a base commit", async () => {
        joukkoFileFound(true, false)
        answerConfirmations(true, true)

        const result = await start()

        assert.equal(result, STARTED)
        assert.deepEqual(argumentsOf(joukko.checkoutUpToDateBranch), [["my-branch"]])
        assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch"]])
        assert.deepEqual(argumentsOf(git.createCommit), [["My commit message"]])
      })
    })

    describe("and a new branch for the session", () => {
      beforeEach(() => {
        git.checkIfBranchExists.mock.mockImplementation(async () => false)
      })

      test("aborts with the error message when the change to the base branch throws", async () => {
        joukkoFileFound(true)
        answerConfirmations(true)
        joukko.changeToBranch.mock.mockImplementation(() => { throw "change error" })

        const result = await start()

        assert.equal(result, "aborted")
        assert.deepEqual(argumentsOf(joukko.abort), [["Could not start mob session on another branch. change error"]])
        assert.equal(joukko.checkoutNewLocalBranch.mock.callCount(), 0)
      })

      describe("and a joukko file on the base branch", () => {
        beforeEach(() => {
          joukkoFileFound(true, true)
        })

        test("aborts when the user does not confirm the joukko file update", async () => {
          answerConfirmations(true, false)

          const result = await start()

          assert.equal(result, "aborted")
          assert.equal(joukko.checkoutNewLocalBranch.mock.callCount(), 0)
        })

        test("logs the error and aborts when the branch checkout throws", async () => {
          answerConfirmations(true, true)
          joukko.checkoutNewLocalBranch.mock.mockImplementation(checkoutError)

          const result = await start()

          assert.equal(result, "aborted")
          assert.deepEqual(argumentsOf(logger.logError).at(-1), ["checkout error"])
        })

        test("starts the session on the new branch with an updated joukko file and a base commit", async () => {
          answerConfirmations(true, true)

          const result = await start()

          assert.equal(result, STARTED)
          assert.deepEqual(argumentsOf(joukko.changeToBranch), [["my-base-branch"]])
          assert.deepEqual(argumentsOf(joukko.checkoutNewLocalBranch), [["my-branch"]])
          assert.deepEqual(argumentsOf(joukko.updateJoukkoBranchFileBranch), [["my-branch"]])
          assert.deepEqual(argumentsOf(git.createCommit), [["My commit message"]])
        })
      })

      describe("and no joukko file on the base branch", () => {
        beforeEach(() => {
          joukkoFileFound(true, false)
        })

        test("aborts when the user does not confirm the start", async () => {
          answerConfirmations(true, false)

          const result = await start()

          assert.equal(result, "aborted")
          assert.equal(joukko.checkoutNewLocalBranch.mock.callCount(), 0)
        })

        test("logs the error and aborts when the branch checkout throws", async () => {
          answerConfirmations(true, true)
          joukko.checkoutNewLocalBranch.mock.mockImplementation(checkoutError)

          const result = await start()

          assert.equal(result, "aborted")
          assert.deepEqual(argumentsOf(logger.logError).at(-1), ["checkout error"])
        })

        test("starts the session on the new branch with a new joukko file and a base commit", async () => {
          answerConfirmations(true, true)

          const result = await start()

          assert.equal(result, STARTED)
          assert.deepEqual(argumentsOf(joukko.changeToBranch), [["my-base-branch"]])
          assert.deepEqual(argumentsOf(joukko.checkoutNewLocalBranch), [["my-branch"]])
          assert.deepEqual(argumentsOf(joukko.createJoukkoBranchFile), [["my-branch"]])
          assert.deepEqual(argumentsOf(git.createCommit), [["My commit message"]])
        })
      })
    })
  })
})
