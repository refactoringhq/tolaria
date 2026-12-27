package md.tolaria.android

import android.app.Application
import org.eclipse.jgit.lib.Config
import org.eclipse.jgit.storage.file.FileBasedConfig
import org.eclipse.jgit.util.FS
import org.eclipse.jgit.util.SystemReader
import java.io.File

class TolariaApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        configureJGitForAndroid()
    }

    /**
     * Points JGit user/system config to app-private storage so JGit never tries
     * to access unreadable `/` or missing `HOME` paths on Android devices.
     */
    private fun configureJGitForAndroid() {
        runCatching {
            val gitHome = File(filesDir, ".tolaria-git").apply { mkdirs() }
            val userCfg = File(gitHome, "gitconfig")
            val delegate = SystemReader.getInstance()
            SystemReader.setInstance(
                object : SystemReader() {
                    override fun getHostname(): String = delegate.hostname
                    override fun getenv(variable: String): String? =
                        if (variable == "HOME") gitHome.absolutePath else delegate.getenv(variable)

                    override fun getProperty(key: String): String? =
                        if (key == "user.home") gitHome.absolutePath else delegate.getProperty(key)

                    override fun openUserConfig(parent: Config?, fs: FS): FileBasedConfig =
                        FileBasedConfig(parent, userCfg, fs)

                    override fun openSystemConfig(parent: Config?, fs: FS): FileBasedConfig =
                        FileBasedConfig(parent, File(gitHome, "systemconfig"), fs)

                    override fun openJGitConfig(parent: Config?, fs: FS): FileBasedConfig =
                        FileBasedConfig(parent, File(gitHome, "jgitconfig"), fs)

                    override fun getCurrentTime(): Long = delegate.currentTime
                    override fun getTimezone(`when`: Long): Int = delegate.getTimezone(`when`)
                },
            )
        }
    }
}
