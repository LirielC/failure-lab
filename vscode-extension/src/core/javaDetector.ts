import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';

export interface JavaInfo {
    path: string;
    version: number;
}

export async function detectJava(): Promise<JavaInfo> {
    // 1. Check user setting
    const configPath = vscode.workspace.getConfiguration('failureLab').get<string>('javaHome');
    if (configPath) {
        const javaExe = resolveJavaExe(configPath);
        if (javaExe) {
            const ver = await getJavaVersion(javaExe);
            if (ver >= 21) { return { path: javaExe, version: ver }; }
        }
        throw new Error(`Java 21+ not found at configured path: ${configPath}`);
    }

    // 2. Check JAVA_HOME
    const javaHome = process.env.JAVA_HOME;
    if (javaHome) {
        const javaExe = resolveJavaExe(javaHome);
        if (javaExe) {
            const ver = await getJavaVersion(javaExe);
            if (ver >= 21) { return { path: javaExe, version: ver }; }
        }
    }

    // 3. Check PATH
    try {
        const ver = await getJavaVersion('java');
        if (ver >= 21) { return { path: 'java', version: ver }; }
    } catch { /* not in PATH or version too low */ }

    // 4. Platform-specific scan
    const candidates = getJavaCandidatePaths();
    for (const candidate of candidates) {
        const javaExe = resolveJavaExe(candidate);
        if (javaExe) {
            try {
                const ver = await getJavaVersion(javaExe);
                if (ver >= 21) { return { path: javaExe, version: ver }; }
            } catch { /* skip */ }
        }
    }

    throw new Error(
        'Java 21+ not found. Install Java 21 or set "failureLab.javaHome" in settings.'
    );
}

function resolveJavaExe(dir: string): string | null {
    const isWindows = process.platform === 'win32';
    const exe = isWindows ? 'java.exe' : 'java';

    // If it's already pointing to the executable
    if (dir.endsWith(exe) && fs.existsSync(dir)) { return dir; }

    // Check bin/java
    const binPath = path.join(dir, 'bin', exe);
    if (fs.existsSync(binPath)) { return binPath; }

    // Check direct java
    const directPath = path.join(dir, exe);
    if (fs.existsSync(directPath)) { return directPath; }

    return null;
}

function getJavaVersion(javaPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
        execFile(javaPath, ['-version'], { timeout: 5000 }, (_err, _stdout, stderr) => {
            // java -version outputs to stderr
            const output = stderr || _stdout || '';
            const match = output.match(/version\s+"(\d+)/);
            if (match) {
                resolve(parseInt(match[1], 10));
            } else {
                reject(new Error(`Cannot parse Java version from: ${output}`));
            }
        });
    });
}

function getJavaCandidatePaths(): string[] {
    const home = process.env.HOME || process.env.USERPROFILE || '';
    const paths: string[] = [];

    if (process.platform === 'win32') {
        // Gradle auto-provisioned JDKs
        const gradleJdks = path.join(home, '.gradle', 'jdks');
        if (fs.existsSync(gradleJdks)) {
            try {
                for (const entry of fs.readdirSync(gradleJdks)) {
                    paths.push(path.join(gradleJdks, entry));
                }
            } catch { /* skip */ }
        }

        // IntelliJ/Android Studio JDKs
        const jdksDir = path.join(home, '.jdks');
        if (fs.existsSync(jdksDir)) {
            try {
                for (const entry of fs.readdirSync(jdksDir)) {
                    paths.push(path.join(jdksDir, entry));
                }
            } catch { /* skip */ }
        }

        // Standard Windows locations
        for (const base of ['C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java', 'C:\\Program Files\\Microsoft']) {
            if (fs.existsSync(base)) {
                try {
                    for (const entry of fs.readdirSync(base)) {
                        if (entry.includes('21') || entry.includes('22') || entry.includes('23')) {
                            paths.push(path.join(base, entry));
                        }
                    }
                } catch { /* skip */ }
            }
        }
    } else {
        // macOS / Linux
        const candidates = [
            path.join(home, '.sdkman', 'candidates', 'java'),
            path.join(home, '.jdks'),
            '/usr/lib/jvm',
            '/Library/Java/JavaVirtualMachines',
        ];
        for (const base of candidates) {
            if (fs.existsSync(base)) {
                try {
                    for (const entry of fs.readdirSync(base)) {
                        const full = path.join(base, entry);
                        // macOS JVMs have Contents/Home structure
                        const macHome = path.join(full, 'Contents', 'Home');
                        if (fs.existsSync(macHome)) {
                            paths.push(macHome);
                        } else {
                            paths.push(full);
                        }
                    }
                } catch { /* skip */ }
            }
        }
    }

    return paths;
}
