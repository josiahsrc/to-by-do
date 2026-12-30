use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

const QUIET: Duration = Duration::from_millis(150);
const LONGEST_WAIT: Duration = Duration::from_secs(1);

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub id: String,
    pub q: Quadrant,
    pub title: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub done: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(try_from = "u8", into = "u8")]
pub enum Quadrant {
    ImportantSoon,
    UnimportantSoon,
    ImportantLater,
    UnimportantLater,
}

impl TryFrom<u8> for Quadrant {
    type Error = String;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 => Ok(Self::ImportantSoon),
            1 => Ok(Self::UnimportantSoon),
            2 => Ok(Self::ImportantLater),
            3 => Ok(Self::UnimportantLater),
            other => Err(format!("there is no box {other}")),
        }
    }
}

impl From<Quadrant> for u8 {
    fn from(value: Quadrant) -> Self {
        value as u8
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Matrix {
    pub id: String,
    pub started_at: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub archived_at: Option<f64>,
    pub items: Vec<Item>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Board {
    pub id: String,
    pub name: String,
    pub current: Matrix,
    pub archive: Vec<Matrix>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(from = "Stored")]
pub struct Doc {
    pub open: String,
    pub boards: Vec<Board>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Stored {
    Boards {
        open: String,
        boards: Vec<Board>,
    },
    BeforeBoards {
        current: Matrix,
        archive: Vec<Matrix>,
    },
}

impl From<Stored> for Doc {
    fn from(stored: Stored) -> Self {
        match stored {
            Stored::Boards { open, boards } => Self { open, boards },
            Stored::BeforeBoards { current, archive } => Self {
                open: "first".into(),
                boards: vec![Board {
                    id: "first".into(),
                    name: "My board".into(),
                    current,
                    archive,
                }],
            },
        }
    }
}

pub struct Files {
    main: PathBuf,
    backup: PathBuf,
}

impl Files {
    pub fn new(dir: &Path) -> io::Result<Self> {
        fs::create_dir_all(dir)?;
        Ok(Self {
            main: dir.join("matrices.json"),
            backup: dir.join("matrices.backup.json"),
        })
    }

    pub fn load(&self) -> io::Result<Option<Doc>> {
        if let Some(doc) = read(&self.main)? {
            fs::copy(&self.main, &self.backup)?;
            return Ok(Some(doc));
        }
        read(&self.backup)
    }

    pub fn write(&self, doc: &Doc) -> io::Result<()> {
        let draft = self.main.with_extension("json.new");
        let mut file = File::create(&draft)?;
        file.write_all(&serde_json::to_vec_pretty(doc)?)?;
        file.sync_all()?;
        fs::rename(&draft, &self.main)
    }
}

fn read(path: &Path) -> io::Result<Option<Doc>> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    if let Ok(doc) = serde_json::from_slice(&bytes) {
        return Ok(Some(doc));
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    fs::rename(
        path,
        path.with_extension(format!("unreadable-{stamp}.json")),
    )?;
    Ok(None)
}

enum Message {
    Save(f64, Doc),
    Flush(Sender<()>),
}

pub struct Writer(Sender<Message>);

impl Writer {
    pub fn start(files: Files, on_error: impl Fn(String) + Send + 'static) -> Self {
        let (sender, receiver) = mpsc::channel();
        thread::spawn(move || {
            let mut newest = f64::MIN;
            let mut pending: Option<(Doc, Instant)> = None;
            let commit = |pending: &mut Option<(Doc, Instant)>| {
                if let Some((doc, _)) = pending.take()
                    && let Err(error) = files.write(&doc)
                {
                    on_error(error.to_string());
                }
            };
            loop {
                let message = match &pending {
                    None => receiver.recv().map_err(|_| RecvTimeoutError::Disconnected),
                    Some((_, since)) => {
                        let left = LONGEST_WAIT.saturating_sub(since.elapsed());
                        receiver.recv_timeout(QUIET.min(left))
                    }
                };
                match message {
                    Ok(Message::Save(revision, doc)) if revision >= newest => {
                        newest = revision;
                        let since = pending.take().map_or_else(Instant::now, |(_, since)| since);
                        pending = Some((doc, since));
                    }
                    Ok(Message::Save(..)) => {}
                    Ok(Message::Flush(done)) => {
                        commit(&mut pending);
                        let _ = done.send(());
                    }
                    Err(RecvTimeoutError::Timeout) => commit(&mut pending),
                    Err(RecvTimeoutError::Disconnected) => {
                        commit(&mut pending);
                        return;
                    }
                }
            }
        });
        Self(sender)
    }

    pub fn save(&self, revision: f64, doc: Doc) -> Result<(), String> {
        self.0
            .send(Message::Save(revision, doc))
            .map_err(|_| "the writer has stopped".to_string())
    }

    pub fn flush(&self) {
        let (sender, receiver) = mpsc::channel();
        if self.0.send(Message::Flush(sender)).is_ok() {
            let _ = receiver.recv_timeout(Duration::from_secs(5));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn matrix(title: &str) -> Matrix {
        Matrix {
            id: "a".into(),
            started_at: 1.0,
            archived_at: None,
            items: vec![Item {
                id: "b".into(),
                q: Quadrant::ImportantLater,
                title: title.into(),
                notes: "line one\nline two".into(),
                done: false,
            }],
        }
    }

    fn doc(title: &str) -> Doc {
        let board = |id: &str, title: &str| Board {
            id: id.into(),
            name: format!("Board {id}"),
            current: matrix(title),
            archive: vec![],
        };
        Doc {
            open: "two".into(),
            boards: vec![board("one", "elsewhere"), board("two", title)],
        }
    }

    #[test]
    fn first_launch_has_nothing_to_load() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(Files::new(dir.path()).unwrap().load().unwrap(), None);
    }

    #[test]
    fn what_is_written_is_what_loads() {
        let dir = tempfile::tempdir().unwrap();
        let files = Files::new(dir.path()).unwrap();
        files.write(&doc("Émile’s 🍞")).unwrap();
        assert_eq!(files.load().unwrap(), Some(doc("Émile’s 🍞")));
    }

    #[test]
    fn lists_saved_before_boards_become_the_first_board() {
        let dir = tempfile::tempdir().unwrap();
        let old = serde_json::json!({ "current": matrix("now"), "archive": [matrix("then")] });
        fs::write(dir.path().join("matrices.json"), old.to_string()).unwrap();
        let doc = Files::new(dir.path()).unwrap().load().unwrap().unwrap();
        assert_eq!(doc.boards.len(), 1);
        assert_eq!(doc.open, doc.boards[0].id);
        assert_eq!(doc.boards[0].current, matrix("now"));
        assert_eq!(doc.boards[0].archive, vec![matrix("then")]);
    }

    #[test]
    fn a_damaged_file_is_kept_and_the_backup_loads() {
        let dir = tempfile::tempdir().unwrap();
        let files = Files::new(dir.path()).unwrap();
        files.write(&doc("safe")).unwrap();
        files.load().unwrap();
        fs::write(dir.path().join("matrices.json"), "{\"current\":").unwrap();
        assert_eq!(files.load().unwrap(), Some(doc("safe")));
        let kept = fs::read_dir(dir.path())
            .unwrap()
            .filter(|entry| {
                let name = entry.as_ref().unwrap().file_name();
                name.to_string_lossy().contains("unreadable")
            })
            .count();
        assert_eq!(kept, 1);
    }

    #[test]
    fn an_item_outside_the_four_boxes_is_refused() {
        assert!(serde_json::from_str::<Item>(r#"{"id":"a","q":4,"title":"x"}"#).is_err());
    }

    #[test]
    fn flush_writes_the_newest_save_even_when_they_arrive_out_of_order() {
        let dir = tempfile::tempdir().unwrap();
        let writer = Writer::start(Files::new(dir.path()).unwrap(), |e| panic!("{e}"));
        writer.save(1.0, doc("first")).unwrap();
        writer.save(3.0, doc("third")).unwrap();
        writer.save(2.0, doc("second")).unwrap();
        writer.flush();
        let files = Files::new(dir.path()).unwrap();
        assert_eq!(files.load().unwrap(), Some(doc("third")));
    }

    #[test]
    fn a_save_reaches_the_disk_without_a_flush() {
        let dir = tempfile::tempdir().unwrap();
        let writer = Writer::start(Files::new(dir.path()).unwrap(), |e| panic!("{e}"));
        writer.save(1.0, doc("typed")).unwrap();
        thread::sleep(Duration::from_millis(800));
        let files = Files::new(dir.path()).unwrap();
        assert_eq!(files.load().unwrap(), Some(doc("typed")));
    }
}
