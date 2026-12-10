"""在激活的 ESP-IDF 6.1 环境运行；只构建/检查文件，无串口操作。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from importlib.metadata import version

ROOT = Path(__file__).resolve().parent
IDF_COMMIT = 'fff9895c82d744c7237be8847347bdd1b07c6643'
CHIP = 'esp32c6'
PROJECT = 'edk60_module_ota'
BIN = 'edk60-module-ota.bin'


def check(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def text(*args):
    return subprocess.check_output(args, encoding='utf-8', errors='replace').strip()


def build(out):
    from esptool.bin_image import LoadFirmwareImage

    idf = Path(os.environ['IDF_PATH']).resolve()
    check(text('git', '-C', idf, 'rev-parse', 'HEAD') == IDF_COMMIT, '需要交接单指定的 ESP-IDF v6.1 commit')
    dirty = text('git', '-C', idf, 'status', '--porcelain', '--ignore-submodules=none', '--untracked-files=no')
    check(not dirty, 'SDK 受跟踪文件或子模块有改动')
    extras = text('git', '-C', idf, 'ls-files', '--others', '--exclude-standard').splitlines()
    check(set(extras) <= {'version.txt', 'tools/requirements/requirements.merged.txt'}, 'SDK 存在未识别的本地文件')
    if 'version.txt' in extras:
        check((idf / 'version.txt').read_text().strip() == '6.1.0', '本地 SDK 版本标记不符')
    check(version('esptool') == '5.3.1', '需要 esptool 5.3.1')
    gcc = text('riscv32-esp-elf-gcc', '--version').splitlines()[0]
    check('15.2.0' in gcc, '需要 Espressif GCC 15.2.0')
    # 每次从新的目录构建，不读取旧 sdkconfig 或遗留的 app.bin。
    stage = Path(tempfile.mkdtemp(prefix='edk60-ota-'))
    print('构建目录:', stage, flush=True)
    files = [ROOT / 'CMakeLists.txt', ROOT / 'sdkconfig.defaults']
    files += sorted(p for p in (ROOT / 'main').rglob('*') if p.is_file())
    sources = {}
    for p in files:
        rel = p.relative_to(ROOT)
        dest = stage / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, dest)
        sources[rel.as_posix()] = sha(dest.read_bytes())
    subprocess.run([sys.executable, idf / 'tools/idf.py', '-DIDF_TARGET=' + CHIP, 'build'], cwd=stage, check=True)
    b = stage / 'build'
    read_json = lambda p: json.loads((b / p).read_text(encoding='utf-8'))
    project = read_json('project_description.json')
    config = read_json('flasher_args.json')
    check(project['project_name'] == PROJECT and project['project_version'] == '1.0.0', '工程标识或版本错误')
    check(config['extra_esptool_args']['chip'] == CHIP and config['flash_settings']['flash_size'] == '4MB', '芯片或 Flash 配置错误')
    offsets = {int(k, 0): v for k, v in config['flash_files'].items()}
    check(offsets == {0: 'bootloader/bootloader.bin', 0x8000: 'partition_table/partition-table.bin', 0x10000: PROJECT + '.bin'}, '非预期镜像布局')
    sys.path.insert(0, str(idf / 'components/partition_table'))
    import gen_esp32part as pt
    pt.offset_part_table = 0x8000
    table_data = (b / offsets[0x8000]).read_bytes()
    table = pt.PartitionTable.from_binary(table_data)
    table.verify()
    check(table.to_binary() == table_data, '分区表非标准格式或缺少 MD5')
    factory, = table.find_by_type('app', 'factory')
    check(factory.offset == 0x10000 and all(p.offset + p.size <= 4 * 1024**2 for p in table), '分区越界')
    segments, infos, command = [], [], [sys.executable, '-m', 'esptool', '--chip', CHIP, 'merge-bin', '-o', str(stage / BIN)]
    for offset, filename in sorted(offsets.items()):
        path = b / filename
        data = path.read_bytes()
        if offset != 0x8000:
            image = LoadFirmwareImage(CHIP, data)
            check(image.chip_id == image.ROM_LOADER.IMAGE_CHIP_ID and image.checksum == image.calculate_checksum(), 'ESP 镜像头或校验和错误')
            check(image.append_digest and image.stored_digest == image.calc_digest and image.data_length + 32 == len(data), 'ESP 镜像摘要或长度错误')
            infos.append(text(sys.executable, '-m', 'esptool', '--chip', CHIP, 'image-info', str(path)))
        limit = {0: 0x8000, 0x8000: 4096, 0x10000: factory.size}[offset]
        check(0 < len(data) <= limit, '镜像越过所属区域')
        segments.append(dict(file=filename, offset=offset, bytes=len(data), sha256=sha(data)))
        command += [hex(offset), str(path)]
    subprocess.run(command, check=True)
    blob = (stage / BIN).read_bytes()
    end = 0
    for s in segments:
        offset = s['offset']
        check(blob[end:offset] == b'\xff' * (offset-end), '合并间隙数据错误')
        end = offset + s['bytes']
        check(sha(blob[offset:end]) == s['sha256'], '合并镜像与输入不符')
    check(len(blob) == end, '合并长度错误')
    m = dict(name='EDK60 module OTA bridge', version='1.0.0', identity='EDK60-OTA/1.0.0', chip=CHIP,
             board='EDK60_VA V1.0 / ESP32-C6-MINI-1-N4', validation='offline-build-only',
             hardwareVerified=False, moduleWriteEnabled=False, installAllowed=False,
             warning='Offline candidate for an empty EDK60 only. A contiguous write replaces NVS and phy_init; not a data-preserving upgrade.',
             idfInstallerFiles={p: sha((idf / p).read_bytes()) for p in extras},
             buildToolsSha256={p: sha((ROOT / p).read_bytes()) for p in ['build_candidate.py', 'build-local.ps1']},
             image=BIN, offset=0, bytes=len(blob), sha256=sha(blob),
             flash=config['flash_settings'], segments=segments, partitions=[dict(name=p.name, offset=p.offset, bytes=p.size) for p in table],
             sourceFiles=sources, sourceSha256=sha(json.dumps(sources, sort_keys=True, separators=(',', ':')).encode()),
             sdkconfigSha256=sha((stage / 'sdkconfig').read_bytes()), idfCommit=IDF_COMMIT, gcc=gcc, esptool=version('esptool'))
    # 只向新目录交付，避免把一次失败的验证或新候选混入已有制品。
    out.mkdir(parents=True, exist_ok=False)
    (out / BIN).write_bytes(blob)
    (out / 'image-info.txt').write_text('\n\n'.join(infos) + '\n', encoding='utf-8')
    (out / 'manifest.json').write_text(json.dumps(m, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f"通过：{out / BIN} ({len(blob)} bytes), SHA-256 {m['sha256']}")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True, help='新制品目录（不能已存在）')
    args = parser.parse_args()
    if args.out.exists():
        parser.error('请给出尚不存在的输出目录')
    build(args.out.resolve())
