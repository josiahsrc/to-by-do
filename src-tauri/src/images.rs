use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

pub struct Images {
    dir: PathBuf,
    added: AtomicU32,
}

fn kind(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some(("png", "image/png")),
        [0xff, 0xd8, 0xff, ..] => Some(("jpg", "image/jpeg")),
        [b'G', b'I', b'F', b'8', ..] => Some(("gif", "image/gif")),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some(("webp", "image/webp")),
        _ => None,
    }
}

impl Images {
    pub fn new(data: &Path) -> Self {
        Self {
            dir: data.join("images"),
            added: AtomicU32::new(0),
        }
    }

    pub fn add(&self, bytes: &[u8]) -> io::Result<String> {
        let (ending, _) = kind(bytes).ok_or(io::ErrorKind::InvalidData)?;
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let count = self.added.fetch_add(1, Ordering::Relaxed);
        let name = format!("{stamp}-{count}.{ending}");
        fs::create_dir_all(&self.dir)?;
        let draft = self.dir.join(format!("{name}.new"));
        fs::write(&draft, bytes)?;
        fs::rename(draft, self.dir.join(&name))?;
        Ok(name)
    }

    pub fn read(&self, name: &str) -> Option<(&'static str, Vec<u8>)> {
        let safe = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '.';
        if name.starts_with('.') || !name.chars().all(safe) {
            return None;
        }
        let bytes = fs::read(self.dir.join(name)).ok()?;
        let (_, mime) = kind(&bytes)?;
        Some((mime, bytes))
    }

    pub fn sweep(&self) -> io::Result<()> {
        let Ok(images) = fs::read_dir(&self.dir) else {
            return Ok(());
        };
        let mut lists = String::new();
        for entry in fs::read_dir(self.dir.parent().unwrap_or(&self.dir))? {
            let path = entry?.path();
            if path.is_file() {
                lists.push_str(&String::from_utf8_lossy(&fs::read(path)?));
            }
        }
        for entry in images {
            let entry = entry?;
            if !lists.contains(&*entry.file_name().to_string_lossy()) {
                fs::remove_file(entry.path())?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = &[0x89, b'P', b'N', b'G', 1, 2, 3];

    #[test]
    fn an_added_image_reads_back() {
        let dir = tempfile::tempdir().unwrap();
        let images = Images::new(dir.path());
        let first = images.add(PNG).unwrap();
        let second = images.add(PNG).unwrap();
        assert_ne!(first, second);
        assert_eq!(images.read(&first), Some(("image/png", PNG.to_vec())));
    }

    #[test]
    fn only_images_are_taken_in_or_given_out() {
        let dir = tempfile::tempdir().unwrap();
        let images = Images::new(dir.path());
        assert!(images.add(b"<svg onload=alert(1)>").is_err());
        images.add(PNG).unwrap();
        fs::write(dir.path().join("matrices.json"), PNG).unwrap();
        fs::write(dir.path().join("images/notes.txt"), "hello").unwrap();
        assert_eq!(images.read("../matrices.json"), None);
        assert_eq!(images.read(".."), None);
        assert_eq!(images.read("notes.txt"), None);
    }

    #[test]
    fn sweeping_removes_only_images_no_list_mentions() {
        let dir = tempfile::tempdir().unwrap();
        let images = Images::new(dir.path());
        images.sweep().unwrap();
        let [current, backup, unused] = [(); 3].map(|()| images.add(PNG).unwrap());
        fs::write(dir.path().join("matrices.json"), format!("![]({current})")).unwrap();
        fs::write(
            dir.path().join("matrices.backup.json"),
            format!("![]({backup})"),
        )
        .unwrap();
        images.sweep().unwrap();
        assert!(images.read(&current).is_some());
        assert!(images.read(&backup).is_some());
        assert!(images.read(&unused).is_none());
    }
}
