import CLibgit2

precondition(git_libgit2_init() > 0)
precondition(git_libgit2_features() & Int32(GIT_FEATURE_HTTPS.rawValue) != 0)

let transport = git_libgit2_feature_backend(GIT_FEATURE_HTTPS)
precondition(transport.map { String(cString: $0) } == "securetransport")

var options = git_clone_options()
precondition(git_clone_options_init(&options, UInt32(GIT_CLONE_OPTIONS_VERSION)) == 0)
precondition(options.fetch_opts.depth == 0)

_ = git_clone
_ = git_remote_fetch
_ = git_remote_push
_ = git_credential_userpass_plaintext_new
_ = git_repository_index
_ = git_index_add_bypath
_ = git_index_remove_bypath
_ = git_index_write
_ = git_index_write_tree
_ = git_commit_create
_ = git_merge_analysis
_ = git_merge_commits
_ = git_index_conflict_iterator_new
_ = git_index_conflict_next
_ = git_index_conflict_remove

precondition(git_libgit2_shutdown() == 0)
print("libgit2 HTTPS and full-history defaults verified")
