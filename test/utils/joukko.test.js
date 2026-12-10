const { beforeEach, describe, test } = require("node:test")
const assert = require("node:assert/strict")

const { argumentsOf, mockModule, resetMocks } = require("../helpers/mockModule")

const file = mockModule(require.resolve("../../src/utils/file"), [
  "createFileWithJson",
  "fileExists",
  "readFileContent",
  "removeFile",
])
const git = mockModule(require.resolve("../../src/utils/git"), [
  "abortRebase",
  "addFile",
  "checkIfBranchExistsInRemote",
  "checkIfBranchExistsLocally",
  "checkoutBranch",
  "checkoutNewBranch",
  "deleteBranch",
  "getCurrentBranch",
  "getDefaultBranch",
  "getPathForGitRoot",
  "getRemoteBranches",
  "getStatus",
  "hasChanges",
  "hasUntracked",
  "improveKnowledgeOfRemoteBranches",
  "isGitDirectory",
  "pushTo",
  "renameBranch",
  "updateBranchWithPullRebase",
])
const logger = mockModule(require.resolve("../../src/utils/log"), [
  "log",
  "logError",
  "logNok",
  "logOk",
  "logWarning",
])
const userInput = mockModule(require.resolve("../../src/utils/userInput"), [
  "getUserConfirmation",
  "getUserInput",
])

const {
  changeToBranch,
  changeToDefaultBranch,
  changeToJoukkoMobBranch,
  checkJoukkoFile,
  checkoutUpToDateBranch,
  createJoukkoBranchFile,
  getBranchNamesForListing,
  getBranchNameFromRemotePath,
  getBranchNamesFromRemotePathBranchList,
  isBranchCurrentBranch,
  isCurrentBranchTheDefaultBranch,
  isSelectedOptionValid,
  joukkoFileEmpty,
  joukkoFileHasBranchName,
  preCheckForFinishAndPassOk,
  preCheckForRenameOk,
  preCheckForStartOk,
  preCheckForTakeOk,
  readJoukkoFileBranch,
  readJoukkoFileContent,
  reCheckoutBranchFromRemote,
  updateBranch,
} = require("../../src/utils/joukko")

const returns = (mockFunction, value) => mockFunction.mock.mockImplementation(() => value)
const resolves = (mockFunction, value) => mockFunction.mock.mockImplementation(async () => value)
const throws = (mockFunction, error) => mockFunction.mock.mockImplementation(() => { throw error })

const joukkoFileContains = content => {
  returns(file.fileExists, true)
  returns(file.readFileContent, content)
}

const branches = ({ current, defaultBranch }) => {
  resolves(git.getCurrentBranch, current)
  resolves(git.getDefaultBranch, defaultBranch)
}

describe("joukko", () => {
  beforeEach(() => {
    resetMocks(file, git, logger, userInput)
    resolves(git.getPathForGitRoot, "repo-root-path")
  })

  describe("getBranchNameFromRemotePath", () => {
    test("returns the branch name without the remote name", () => {
      assert.equal(getBranchNameFromRemotePath("origin/main"), "main")
      assert.equal(getBranchNameFromRemotePath("origin/develop"), "develop")
      assert.equal(getBranchNameFromRemotePath("origin/add-new-feature"), "add-new-feature")
    })
  })

  describe("getBranchNamesFromRemotePathBranchList", () => {
    test("returns the branch names without the remote name", () => {
      assert.deepEqual(getBranchNamesFromRemotePathBranchList({ all: ["remote/my-branch"] }), ["my-branch"])
    })

    test("returns the branch names in alphabetical order", () => {
      const remoteBranches = { all: ["origin/main", "origin/develop", "origin/add-new-feature"] }

      assert.deepEqual(getBranchNamesFromRemotePathBranchList(remoteBranches), ["add-new-feature", "develop", "main"])
    })
  })

  describe("getBranchNamesForListing", () => {
    const numbered = (index, text) => `[\x1b[32m${index}\x1b[0m]: ${text}`
    const branchNames = ["add-new-feature", "develop", "main"]

    test("returns the numbered branch names when showOptionOther is false", () => {
      assert.deepEqual(getBranchNamesForListing(branchNames, false), [
        numbered(0, "add-new-feature"),
        numbered(1, "develop"),
        numbered(2, "main"),
      ])
    })

    test("returns the numbered branch names and the option Other when showOptionOther is true", () => {
      assert.deepEqual(getBranchNamesForListing(branchNames, true), [
        numbered(0, "add-new-feature"),
        numbered(1, "develop"),
        numbered(2, "main"),
        numbered(3, "Other..."),
      ])
    })
  })

  describe("isSelectedOptionValid", () => {
    test("returns false when the selection is not a number", () => {
      assert.equal(isSelectedOptionValid("b3", 5), false)
      assert.equal(isSelectedOptionValid("number", 5), false)
    })

    test("returns false when the selection is outside the options", () => {
      assert.equal(isSelectedOptionValid("-1", 5), false)
      assert.equal(isSelectedOptionValid("5", 5), false)
    })

    test("returns true when the selection is inside the options, also with spaces around it", () => {
      assert.equal(isSelectedOptionValid("3  ", 5), true)
      assert.equal(isSelectedOptionValid("  4", 5), true)
      assert.equal(isSelectedOptionValid("0", 5), true)
    })
  })

  describe("changeToBranch", () => {
    test("throws when the branch name is empty", async () => {
      await assert.rejects(changeToBranch(""), error => error === "Branch name is empty.")
      await assert.rejects(changeToBranch(), error => error === "Branch name is empty.")
    })

    test("throws when the branch is the current branch", async () => {
      resolves(git.getCurrentBranch, "my-branch")

      await assert.rejects(changeToBranch("my-branch"), error => error === "Already on the branch.")
    })

    test("checks out the branch when it is not the current branch", async () => {
      resolves(git.getCurrentBranch, "my-branch")

      await changeToBranch("my-new-branch")

      assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-new-branch"]])
    })
  })

  describe("changeToDefaultBranch", () => {
    test("throws when no default branch is found", async () => {
      resolves(git.getDefaultBranch, "")

      await assert.rejects(changeToDefaultBranch(), error => error === "No default branch found.")
    })

    test("throws when the current branch is the default branch", async () => {
      branches({ current: "my-branch", defaultBranch: "my-branch" })

      await assert.rejects(changeToDefaultBranch(), error => error === "Current branch is the default branch.")
    })

    test("checks out the default branch when it is not the current branch", async () => {
      branches({ current: "my-branch", defaultBranch: "my-default-branch" })

      await changeToDefaultBranch()

      assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-default-branch"]])
    })
  })

  describe("changeToJoukkoMobBranch", () => {
    beforeEach(() => {
      resolves(git.getCurrentBranch, "my-branch")
    })

    test("throws when no mob branch is given", async () => {
      await assert.rejects(changeToJoukkoMobBranch(), error => error === "No joukko mob branch given.")
    })

    test("throws when the mob branch is the current branch", async () => {
      await assert.rejects(changeToJoukkoMobBranch("my-branch"), error => error === "Current branch is the joukko mob branch.")
    })

    test("checks out and updates the mob branch when it exists locally", async () => {
      resolves(git.checkIfBranchExistsLocally, true)
      resolves(git.checkIfBranchExistsInRemote, true)
      resolves(git.checkoutBranch, undefined)

      await changeToJoukkoMobBranch("my-mob-branch")

      assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-mob-branch"]])
      assert.deepEqual(argumentsOf(git.updateBranchWithPullRebase), [["my-mob-branch"]])
    })

    test("checks out the mob branch from remote when it exists only in remote", async () => {
      resolves(git.checkIfBranchExistsLocally, false)
      resolves(git.checkIfBranchExistsInRemote, true)

      await changeToJoukkoMobBranch("my-mob-branch")

      assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-mob-branch"]])
      assert.equal(git.checkoutNewBranch.mock.callCount(), 0)
    })

    test("creates the mob branch when it exists neither locally nor in remote", async () => {
      resolves(git.checkIfBranchExistsLocally, false)
      resolves(git.checkIfBranchExistsInRemote, false)

      await changeToJoukkoMobBranch("my-mob-branch")

      assert.deepEqual(argumentsOf(git.checkoutNewBranch), [["my-mob-branch"]])
      assert.equal(git.checkoutBranch.mock.callCount(), 0)
    })
  })

  describe("checkJoukkoFile", () => {
    test("returns false when the joukko file does not exist", async () => {
      returns(file.fileExists, false)

      assert.equal(await checkJoukkoFile(), false)
    })

    test("returns false when the joukko file has no branch name", async () => {
      joukkoFileContains('{"test": "shouldFail"}')

      assert.equal(await checkJoukkoFile(), false)
    })

    test("returns true when the joukko file has a branch name", async () => {
      joukkoFileContains('{"branch": "my-branch"}')

      assert.equal(await checkJoukkoFile(), true)
    })
  })

  describe("checkoutUpToDateBranch", () => {
    test("checks out the local branch when the branch is not in remote", async () => {
      resolves(git.checkIfBranchExistsInRemote, false)
      resolves(git.checkIfBranchExistsLocally, true)
      resolves(git.getCurrentBranch, "my-current-branch")

      await checkoutUpToDateBranch("my-branch")

      assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-branch"]])
      assert.equal(git.checkoutNewBranch.mock.callCount(), 0)
    })

    test("creates a local branch when the branch is neither in remote nor local", async () => {
      resolves(git.checkIfBranchExistsInRemote, false)
      resolves(git.checkIfBranchExistsLocally, false)
      resolves(git.getCurrentBranch, "my-current-branch")

      await checkoutUpToDateBranch("my-branch")

      assert.deepEqual(argumentsOf(git.checkoutNewBranch), [["my-branch"]])
      assert.equal(git.checkoutBranch.mock.callCount(), 0)
    })

    test("deletes the current branch and checks it out from remote when the branch is in remote", async () => {
      resolves(git.checkIfBranchExistsInRemote, true)
      branches({ current: "my-branch", defaultBranch: "my-default-branch" })

      await checkoutUpToDateBranch("my-branch")

      assert.deepEqual(argumentsOf(git.deleteBranch), [["my-branch"]])
      assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-default-branch"], ["my-branch"]])
    })
  })

  describe("createJoukkoBranchFile", () => {
    test("throws the error when the file creation fails", async () => {
      throws(file.createFileWithJson, "file creation error")

      await assert.rejects(createJoukkoBranchFile("my-branch"), error => error === "file creation error")
    })

    test("creates the joukko file with the branch and logs it", async () => {
      await createJoukkoBranchFile("my-branch")

      assert.deepEqual(argumentsOf(file.createFileWithJson), [["repo-root-path", ".joukko", '{"branch":"my-branch"}']])
      assert.deepEqual(argumentsOf(logger.log), [["Joukko branch file created."]])
    })

    test("creates the joukko file without a log when silent is true", async () => {
      await createJoukkoBranchFile("my-branch", true)

      assert.equal(file.createFileWithJson.mock.callCount(), 1)
      assert.equal(logger.log.mock.callCount(), 0)
    })
  })

  describe("isBranchCurrentBranch", () => {
    test("returns false when the branch is not the current branch", async () => {
      resolves(git.getCurrentBranch, "my-current-branch")

      assert.equal(await isBranchCurrentBranch("my-branch"), false)
    })

    test("returns true when the branch is the current branch", async () => {
      resolves(git.getCurrentBranch, "my-current-branch")

      assert.equal(await isBranchCurrentBranch("my-current-branch"), true)
    })
  })

  describe("isCurrentBranchTheDefaultBranch", () => {
    test("returns false when the current branch is not the default branch", async () => {
      branches({ current: "my-current-branch", defaultBranch: "my-default-branch" })

      assert.equal(await isCurrentBranchTheDefaultBranch(), false)
    })

    test("returns true when the current branch is the default branch", async () => {
      branches({ current: "my-current-branch", defaultBranch: "my-current-branch" })

      assert.equal(await isCurrentBranchTheDefaultBranch(), true)
    })
  })

  describe("joukkoFileEmpty", () => {
    test("returns true when the file has no content", async () => {
      returns(file.readFileContent, undefined)

      assert.equal(await joukkoFileEmpty(), true)
    })

    test("returns true when the file content is empty", async () => {
      returns(file.readFileContent, "")

      assert.equal(await joukkoFileEmpty(), true)
    })

    test("returns true when the file content is only spaces", async () => {
      returns(file.readFileContent, "     ")

      assert.equal(await joukkoFileEmpty(), true)
    })

    test("returns false when the file has content", async () => {
      returns(file.readFileContent, "content")

      assert.equal(await joukkoFileEmpty(), false)
    })
  })

  describe("joukkoFileHasBranchName", () => {
    test("returns false when the file content is empty", async () => {
      returns(file.readFileContent, "")

      assert.equal(await joukkoFileHasBranchName(), false)
    })

    test("returns false when the file content is not valid JSON", async () => {
      returns(file.readFileContent, "content")

      assert.equal(await joukkoFileHasBranchName(), false)
    })

    test("returns false when the file JSON has no branch key", async () => {
      returns(file.readFileContent, "{}")

      assert.equal(await joukkoFileHasBranchName(), false)
    })

    test("returns false when the file JSON has an empty branch", async () => {
      returns(file.readFileContent, '{"branch": ""}')

      assert.equal(await joukkoFileHasBranchName(), false)
    })

    test("returns true when the file JSON has a branch", async () => {
      returns(file.readFileContent, '{"branch": "my-branch"}')

      assert.equal(await joukkoFileHasBranchName(), true)
    })
  })

  describe("preCheckForFinishAndPassOk", () => {
    beforeEach(() => {
      resolves(git.isGitDirectory, true)
      joukkoFileContains('{"branch": "my-branch"}')
      resolves(git.getCurrentBranch, "my-branch")
    })

    test("returns false when the directory is not a git directory", async () => {
      resolves(git.isGitDirectory, false)

      assert.equal(await preCheckForFinishAndPassOk(), false)
    })

    test("returns false when the joukko file does not exist", async () => {
      returns(file.fileExists, false)

      assert.equal(await preCheckForFinishAndPassOk(), false)
    })

    test("returns false when the joukko file has no branch name", async () => {
      joukkoFileContains('{"branch": ""}')

      assert.equal(await preCheckForFinishAndPassOk(), false)
    })

    test("returns false when the current branch is not the joukko branch", async () => {
      resolves(git.getCurrentBranch, "my-current-branch")

      assert.equal(await preCheckForFinishAndPassOk(), false)
    })

    test("returns true when the current branch is the joukko branch", async () => {
      assert.equal(await preCheckForFinishAndPassOk(), true)
    })
  })

  describe("preCheckForRenameOk", () => {
    beforeEach(() => {
      resolves(git.isGitDirectory, true)
      branches({ current: "my-current-branch", defaultBranch: "my-default-branch" })
      joukkoFileContains('{"branch": "my-current-branch"}')
    })

    test("returns false when the directory is not a git directory", async () => {
      resolves(git.isGitDirectory, false)

      assert.equal(await preCheckForRenameOk(), false)
    })

    test("returns false when the current branch is the default branch", async () => {
      resolves(git.getDefaultBranch, "my-current-branch")

      assert.equal(await preCheckForRenameOk(), false)
    })

    test("returns false when the joukko file does not exist", async () => {
      returns(file.fileExists, false)

      assert.equal(await preCheckForRenameOk(), false)
    })

    test("returns false when the joukko file has no branch name", async () => {
      joukkoFileContains('{"branch": ""}')

      assert.equal(await preCheckForRenameOk(), false)
    })

    test("returns true when the current branch is not the default branch and the joukko file has a branch name", async () => {
      assert.equal(await preCheckForRenameOk(), true)
    })
  })

  describe("preCheckForStartOk", () => {
    beforeEach(() => {
      resolves(git.isGitDirectory, true)
      resolves(git.hasChanges, false)
    })

    test("returns false when the directory is not a git directory", async () => {
      resolves(git.isGitDirectory, false)

      assert.equal(await preCheckForStartOk(), false)
    })

    test("returns false when there are changes", async () => {
      resolves(git.hasChanges, true)

      assert.equal(await preCheckForStartOk(), false)
    })

    test("returns true when there are no changes", async () => {
      assert.equal(await preCheckForStartOk(), true)
    })
  })

  describe("preCheckForTakeOk", () => {
    beforeEach(() => {
      resolves(git.isGitDirectory, true)
      resolves(git.hasChanges, false)
      resolves(git.hasUntracked, false)
    })

    test("returns false when the directory is not a git directory", async () => {
      resolves(git.isGitDirectory, false)

      assert.equal(await preCheckForTakeOk(), false)
    })

    test("returns false when there are changes", async () => {
      resolves(git.hasChanges, true)

      assert.equal(await preCheckForTakeOk(), false)
    })

    test("returns false when there are untracked files", async () => {
      resolves(git.hasUntracked, true)

      assert.equal(await preCheckForTakeOk(), false)
    })

    test("returns true when there are no changes and no untracked files", async () => {
      assert.equal(await preCheckForTakeOk(), true)
    })
  })

  describe("readJoukkoFileBranch", () => {
    const readError = error => error === "Could not read branch from joukko file."

    test("throws when the file has no content", async () => {
      returns(file.readFileContent, undefined)

      await assert.rejects(readJoukkoFileBranch(), readError)
    })

    test("throws when the file content is not valid JSON", async () => {
      returns(file.readFileContent, "content")

      await assert.rejects(readJoukkoFileBranch(), readError)
    })

    test("throws when the file JSON has no branch key", async () => {
      returns(file.readFileContent, '{"git": "version"}')

      await assert.rejects(readJoukkoFileBranch(), readError)
    })

    test("throws when the file JSON has an empty branch", async () => {
      returns(file.readFileContent, '{"branch": ""}')

      await assert.rejects(readJoukkoFileBranch(), readError)
    })

    test("returns the branch from the file JSON", async () => {
      returns(file.readFileContent, '{"branch": "my-branch"}')

      assert.equal(await readJoukkoFileBranch(), "my-branch")
    })
  })

  describe("readJoukkoFileContent", () => {
    test("logs the error and returns undefined when reading the file throws", async () => {
      throws(file.readFileContent, "read error")

      const content = await readJoukkoFileContent()

      assert.equal(content, undefined)
      assert.deepEqual(argumentsOf(logger.logError), [["read error"]])
    })

    test("returns the file content", async () => {
      returns(file.readFileContent, "this-is-content")

      assert.equal(await readJoukkoFileContent(), "this-is-content")
    })
  })

  describe("reCheckoutBranchFromRemote", () => {
    describe("when the branch is the current branch", () => {
      beforeEach(() => {
        branches({ current: "my-branch", defaultBranch: "my-default-branch" })
      })

      test("throws when the branch is the default branch", async () => {
        resolves(git.getDefaultBranch, "my-branch")

        await assert.rejects(
          reCheckoutBranchFromRemote("my-branch"),
          error => error === "Current branch is the default branch. Can't remove the branch and checkout.",
        )
      })

      test("logs an error and throws when the checkout of the default branch fails", async () => {
        throws(git.checkoutBranch, "checkout error")

        await assert.rejects(reCheckoutBranchFromRemote("my-branch"), error => error === "checkout error")

        assert.deepEqual(argumentsOf(logger.logError), [["Could not re-checkout branch."]])
        assert.equal(git.deleteBranch.mock.callCount(), 0)
      })

      test("logs an error and throws when the branch deletion fails", async () => {
        throws(git.deleteBranch, "delete error")

        await assert.rejects(reCheckoutBranchFromRemote("my-branch"), error => error === "delete error")

        assert.deepEqual(argumentsOf(logger.logError), [
          ["Could not remove local branch 'my-branch'."],
          ["Could not re-checkout branch."],
        ])
      })

      test("checks out the default branch, deletes the branch and checks it out from remote", async () => {
        await reCheckoutBranchFromRemote("my-branch")

        assert.deepEqual(argumentsOf(git.deleteBranch), [["my-branch"]])
        assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-default-branch"], ["my-branch"]])
      })
    })

    describe("when the branch is not the current branch", () => {
      beforeEach(() => {
        branches({ current: "my-current-branch", defaultBranch: "my-default-branch" })
      })

      test("throws when the branch is the default branch", async () => {
        resolves(git.checkIfBranchExistsLocally, true)

        await assert.rejects(
          reCheckoutBranchFromRemote("my-default-branch"),
          error => error === "The given branch is the default branch. Can't remove the branch.",
        )
      })

      test("deletes the local branch and checks it out from remote", async () => {
        resolves(git.checkIfBranchExistsLocally, true)

        await reCheckoutBranchFromRemote("my-branch")

        assert.deepEqual(argumentsOf(git.deleteBranch), [["my-branch"]])
        assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-branch"]])
      })

      test("checks out the branch from remote when it does not exist locally", async () => {
        resolves(git.checkIfBranchExistsLocally, false)

        await reCheckoutBranchFromRemote("my-branch")

        assert.equal(git.deleteBranch.mock.callCount(), 0)
        assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-branch"]])
      })
    })
  })

  describe("updateBranch", () => {
    describe("when the branch does not exist in remote", () => {
      beforeEach(() => {
        resolves(git.checkIfBranchExistsInRemote, false)
      })

      test("logs that the branch is not updated", async () => {
        await updateBranch("my-branch")

        assert.deepEqual(argumentsOf(logger.log), [["Branch 'my-branch' doesn't exist in remote. Not updating."]])
        assert.equal(git.updateBranchWithPullRebase.mock.callCount(), 0)
      })

      test("updates the remote branch list when the remote is not updated yet", async () => {
        await updateBranch("my-branch")

        assert.equal(git.improveKnowledgeOfRemoteBranches.mock.callCount(), 1)
      })

      test("does not update the remote branch list when the remote is already updated", async () => {
        await updateBranch("my-branch", true)

        assert.equal(git.improveKnowledgeOfRemoteBranches.mock.callCount(), 0)
      })
    })

    describe("when the branch exists in remote", () => {
      const warnings = () => argumentsOf(logger.logWarning).map(([message]) => message)
      const logs = () => argumentsOf(logger.log).map(([message]) => message)

      beforeEach(() => {
        resolves(git.checkIfBranchExistsInRemote, true)
      })

      describe("and the pull fails", () => {
        beforeEach(() => {
          throws(git.updateBranchWithPullRebase, "pull error")
        })

        test("logs the failure and throws when there are no conflicts", async () => {
          resolves(git.getStatus, {})

          await assert.rejects(updateBranch("my-branch", true), error => error === "pull error")

          assert.ok(warnings().includes("Encountered an error with the update."))
          assert.ok(logs().includes("Branch update failed."))
        })

        describe("with conflicts", () => {
          beforeEach(() => {
            resolves(git.getStatus, { conflicted: ["file"] })
          })

          test("logs a warning and throws when the rebase abort fails", async () => {
            throws(git.abortRebase, "rebase error")

            await assert.rejects(updateBranch("my-branch", true), error => error === "rebase error")

            assert.ok(warnings().includes("Could not abort rebase."))
          })

          test("aborts the rebase and throws when the user declines the re-checkout", async () => {
            resolves(userInput.getUserConfirmation, false)

            await assert.rejects(
              updateBranch("my-branch", true),
              error => error === "Not removing the local branch or checkout from remote",
            )

            assert.equal(git.abortRebase.mock.callCount(), 1)
            assert.equal(git.deleteBranch.mock.callCount(), 0)
          })

          test("aborts the rebase and checks out the branch from remote when the user accepts the re-checkout", async () => {
            resolves(userInput.getUserConfirmation, true)
            branches({ current: "my-branch", defaultBranch: "my-default-branch" })

            await updateBranch("my-branch", true)

            assert.equal(git.abortRebase.mock.callCount(), 1)
            assert.deepEqual(argumentsOf(git.checkoutBranch), [["my-default-branch"], ["my-branch"]])
            assert.equal(logs().at(-1), "Branch 'my-branch' updated.")
          })
        })
      })

      test("pulls the branch with a rebase", async () => {
        await updateBranch("my-branch", true)

        assert.deepEqual(argumentsOf(git.updateBranchWithPullRebase), [["my-branch"]])
      })
    })
  })
})
