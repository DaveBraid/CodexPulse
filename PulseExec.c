#include <dlfcn.h>
#include <spawn.h>
#include <stdio.h>
#include <string.h>

// 原地切换至官方应用，保留 Node 传入的 3、4 号私有管道。
int main(int argc, char **argv, char **envp) {
    if (argc < 3 || strcmp(argv[2], "--remote-debugging-pipe") != 0) return 64;
    // 非公开接口可能随系统改变。不可用时交由上层正常打开原版。
    int (*disclaim)(posix_spawnattr_t *, int) =
        dlsym(RTLD_DEFAULT, "responsibility_spawnattrs_setdisclaim");
    if (!disclaim) return 69;
    posix_spawnattr_t attr;
    int err = posix_spawnattr_init(&attr);
    if (err) return 70;
    err = posix_spawnattr_setflags(&attr, POSIX_SPAWN_SETEXEC);
    // 让系统按目标程序自身的身份检查权限，不继承启动器的授权。
    if (!err) err = disclaim(&attr, 1);
    if (!err) err = posix_spawn(NULL, argv[1], NULL, &attr, argv + 1, envp);
    posix_spawnattr_destroy(&attr);
    fprintf(stderr, "Pulse launch failed: %s\n", strerror(err));
    return 70;
}
