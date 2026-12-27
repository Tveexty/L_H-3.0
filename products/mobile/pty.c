// The terminal is opened only by an explicit command in the editor.
// No project script is executed by the bridge when importing an archive.
#include <fcntl.h>
#include <jni.h>
#include <pty.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>
JNIEXPORT jlong JNICALL Java_os_luma_editors_Shell_start(JNIEnv *env,
                                                         jclass cls,
                                                         jstring path,
                                                         jint cols, jint rows) {
  const char *dir = (*env)->GetStringUTFChars(env, path, 0);
  if (!dir)
    return -1;
  struct winsize size = {.ws_row = rows, .ws_col = cols};
  int fd = -1;
  pid_t pid = forkpty(&fd, NULL, NULL, &size);
  if (pid == 0) {
    if (chdir(dir) != 0)
      _exit(126);
    for (int i = 3; i < 1024; i++)
      close(i);
    char *argv[] = {"sh", "-i", NULL};
    char *vars[] = {"HOME=.", "PATH=/system/bin:/system/xbin",
                    "TERM=xterm-256color", "LANG=C.UTF-8", NULL};
    execve("/system/bin/sh", argv, vars);
    _exit(127);
  }
  (*env)->ReleaseStringUTFChars(env, path, dir);
  if (pid < 0)
    return -1;
  fcntl(fd, F_SETFD, FD_CLOEXEC);
  return ((jlong)pid << 32) | fd;
}
JNIEXPORT void JNICALL Java_os_luma_editors_Shell_finish(JNIEnv *env,
                                                         jclass cls, jint pid) {
  if (pid > 0) {
    kill(pid, SIGHUP);
    waitpid(pid, NULL, 0);
  }
}
