use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::cell::RefCell;

const MAX_TASK_CHARS: usize = 2_000;
const MAX_TEXT_CHARS: usize = 3_000;
const MAX_LABEL_CHARS: usize = 200;
const MAX_QUESTION_CHARS: usize = 500;
const MAX_ANSWER_CHARS: usize = 2_000;
const MAX_URL_CHARS: usize = 2_048;
const DEFAULT_MAX_STEPS: u32 = 20;
const HARD_MAX_STEPS: u32 = 50;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Phase {
    Ready,
    AwaitingModel,
    AwaitingApproval,
    AwaitingUser,
    Executing,
    Completed,
    Cancelled,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(tag = "name", content = "args", rename_all = "snake_case")]
enum Action {
    Click {
        x: u16,
        y: u16,
        element: String,
    },
    TypeText {
        x: u16,
        y: u16,
        element: String,
        text: String,
        #[serde(default)]
        press_enter: bool,
    },
    Scroll {
        direction: String,
    },
    Navigate {
        url: String,
    },
    GoBack,
    Wait {
        seconds: f64,
    },
    AskUser {
        question: String,
    },
    AskChoice {
        question: String,
        options: Vec<String>,
    },
    Answer {
        content: String,
    },
}

#[derive(Clone, Debug, Deserialize)]
struct RawAction {
    name: String,
    #[serde(default)]
    args: Value,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum Command {
    Start {
        task: String,
        max_steps: Option<u32>,
    },
    Submit {
        session: u32,
        observed_url: String,
        action: RawAction,
    },
    Approve {
        session: u32,
        request_id: u64,
        approved: bool,
    },
    Reply {
        session: u32,
        request_id: u64,
        value: String,
    },
    Complete {
        session: u32,
        request_id: u64,
        success: bool,
        result: String,
    },
    Cancel {
        session: u32,
    },
    Status {
        session: u32,
    },
}

#[derive(Debug)]
struct Pending {
    request_id: u64,
    action: Action,
}

#[derive(Debug)]
struct Core {
    phase: Phase,
    session: u32,
    step: u32,
    max_steps: u32,
    next_request_id: u64,
    pending: Option<Pending>,
    result: Option<String>,
}

impl Default for Core {
    fn default() -> Self {
        Self {
            phase: Phase::Ready,
            session: 0,
            step: 0,
            max_steps: DEFAULT_MAX_STEPS,
            next_request_id: 1,
            pending: None,
            result: None,
        }
    }
}

impl Core {
    fn process(&mut self, command: Command) -> Value {
        let outcome = match command {
            Command::Start { task, max_steps } => self.start(&task, max_steps),
            Command::Submit {
                session,
                observed_url,
                action,
            } => self.submit(session, &observed_url, action),
            Command::Approve {
                session,
                request_id,
                approved,
            } => self.approve(session, request_id, approved),
            Command::Reply {
                session,
                request_id,
                value,
            } => self.reply(session, request_id, &value),
            Command::Complete {
                session,
                request_id,
                success,
                result,
            } => self.complete(session, request_id, success, &result),
            Command::Cancel { session } => self.cancel(session),
            Command::Status { session } => self.status(session),
        };
        match outcome {
            Ok(value) => value,
            Err(message) => json!({
                "ok": false,
                "error": message,
                "phase": self.phase,
                "session": self.session,
                "step": self.step,
            }),
        }
    }

    fn start(&mut self, task: &str, max_steps: Option<u32>) -> Result<Value, String> {
        if !matches!(
            self.phase,
            Phase::Ready | Phase::Completed | Phase::Cancelled
        ) {
            return Err("An agent run is already active".into());
        }
        let task = task.trim();
        if task.is_empty() || task.chars().count() > MAX_TASK_CHARS {
            return Err("Enter a task of 1 to 2000 characters".into());
        }
        let max_steps = max_steps.unwrap_or(DEFAULT_MAX_STEPS);
        if !(1..=HARD_MAX_STEPS).contains(&max_steps) {
            return Err(format!("Step limit must be between 1 and {HARD_MAX_STEPS}"));
        }
        self.session = self.session.wrapping_add(1).max(1);
        self.phase = Phase::AwaitingModel;
        self.step = 0;
        self.max_steps = max_steps;
        self.next_request_id = 1;
        self.pending = None;
        self.result = None;
        Ok(self.base(true))
    }

    fn submit(
        &mut self,
        session: u32,
        observed_url: &str,
        raw: RawAction,
    ) -> Result<Value, String> {
        self.require_session(session)?;
        if self.phase != Phase::AwaitingModel {
            return Err(format!(
                "Cannot accept an action while the agent is {:?}",
                self.phase
            ));
        }
        if !valid_https_url(observed_url) {
            return Err("The observed page URL is invalid or not HTTPS".into());
        }
        let action = validate_action(raw)?;
        self.step += 1;

        if let Action::Answer { content } = action {
            self.phase = Phase::Completed;
            self.result = Some(content.clone());
            return Ok(json!({
                "ok": true,
                "phase": self.phase,
                "session": self.session,
                "step": self.step,
                "completed": true,
                "answer": content,
            }));
        }

        let request_id = self.next_request_id;
        self.next_request_id = self.next_request_id.wrapping_add(1).max(1);
        let needs_approval = matches!(
            action,
            Action::Click { .. }
                | Action::TypeText { .. }
                | Action::Navigate { .. }
                | Action::GoBack
        );
        let needs_user = matches!(action, Action::AskUser { .. } | Action::AskChoice { .. });
        self.pending = Some(Pending {
            request_id,
            action: action.clone(),
        });
        self.phase = if needs_approval {
            Phase::AwaitingApproval
        } else if needs_user {
            Phase::AwaitingUser
        } else {
            Phase::Executing
        };

        Ok(json!({
            "ok": true,
            "phase": self.phase,
            "session": self.session,
            "step": self.step,
            "request_id": request_id,
            "action": action,
            "requires_approval": needs_approval,
            "requires_user": needs_user,
        }))
    }

    fn approve(&mut self, session: u32, request_id: u64, approved: bool) -> Result<Value, String> {
        self.require_session(session)?;
        if self.phase != Phase::AwaitingApproval {
            return Err("There is no action waiting for approval".into());
        }
        let action = self.require_request(request_id)?.action.clone();
        if !approved {
            self.pending = None;
            self.phase = Phase::Cancelled;
            self.result = Some("Stopped at your request.".into());
            return Ok(self.terminal(true));
        }
        self.phase = Phase::Executing;
        Ok(json!({
            "ok": true,
            "phase": self.phase,
            "session": self.session,
            "step": self.step,
            "request_id": request_id,
            "action": action,
            "approved": true,
        }))
    }

    fn reply(&mut self, session: u32, request_id: u64, value: &str) -> Result<Value, String> {
        self.require_session(session)?;
        if self.phase != Phase::AwaitingUser {
            return Err("There is no question waiting for an answer".into());
        }
        let pending = self.require_request(request_id)?;
        let result = match &pending.action {
            Action::AskUser { .. } => match value {
                "Yes" => "The user said yes.".to_owned(),
                "No" => {
                    self.pending = None;
                    self.phase = Phase::Cancelled;
                    self.result = Some("Stopped at your request.".into());
                    return Ok(self.terminal(true));
                }
                _ => return Err("The answer must be Yes or No".into()),
            },
            Action::AskChoice { options, .. } if options.iter().any(|option| option == value) => {
                format!("The user chose: {value}")
            }
            Action::AskChoice { .. } => {
                return Err("The answer was not one of the offered choices".into())
            }
            _ => return Err("This action is not waiting for a user answer".into()),
        };
        self.pending = None;
        if self.step >= self.max_steps {
            self.phase = Phase::Completed;
            self.result = Some(format!("Stopped after {} steps.", self.max_steps));
        } else {
            self.phase = Phase::AwaitingModel;
        }
        Ok(json!({
            "ok": true,
            "phase": self.phase,
            "session": self.session,
            "step": self.step,
            "result": result,
            "completed": self.phase == Phase::Completed,
            "final_result": self.result,
        }))
    }

    fn complete(
        &mut self,
        session: u32,
        request_id: u64,
        success: bool,
        result: &str,
    ) -> Result<Value, String> {
        self.require_session(session)?;
        if self.phase != Phase::Executing {
            return Err("There is no action executing".into());
        }
        self.require_request(request_id)?;
        if result.chars().count() > MAX_ANSWER_CHARS {
            return Err("Action result is too long".into());
        }
        self.pending = None;
        let result = result.trim();
        let action_result = if success {
            result.to_owned()
        } else {
            format!("Error: {result}")
        };
        if self.step >= self.max_steps {
            self.phase = Phase::Completed;
            self.result = Some(format!("Stopped after {} steps.", self.max_steps));
        } else {
            self.phase = Phase::AwaitingModel;
            self.result = Some(action_result.clone());
        }
        Ok(json!({
            "ok": true,
            "phase": self.phase,
            "session": self.session,
            "step": self.step,
            "result": action_result,
            "completed": self.phase == Phase::Completed,
            "final_result": self.result,
        }))
    }

    fn cancel(&mut self, session: u32) -> Result<Value, String> {
        if self.session != session || self.session == 0 {
            return Err("Agent session is stale".into());
        }
        if !matches!(
            self.phase,
            Phase::Completed | Phase::Cancelled | Phase::Ready
        ) {
            self.phase = Phase::Cancelled;
            self.pending = None;
            self.result = Some("Stopped at your request.".into());
        }
        Ok(self.terminal(true))
    }

    fn status(&self, session: u32) -> Result<Value, String> {
        self.require_session(session)?;
        Ok(self.base(true))
    }

    fn require_session(&self, session: u32) -> Result<(), String> {
        if self.session != session || self.session == 0 {
            return Err("Agent session is stale".into());
        }
        Ok(())
    }

    fn require_request(&self, request_id: u64) -> Result<&Pending, String> {
        self.pending
            .as_ref()
            .filter(|pending| pending.request_id == request_id)
            .ok_or_else(|| "Action request is stale".into())
    }

    fn base(&self, ok: bool) -> Value {
        json!({
            "ok": ok,
            "phase": self.phase,
            "session": self.session,
            "step": self.step,
            "max_steps": self.max_steps,
        })
    }

    fn terminal(&self, ok: bool) -> Value {
        json!({
            "ok": ok,
            "phase": self.phase,
            "session": self.session,
            "step": self.step,
            "completed": self.phase == Phase::Completed,
            "cancelled": self.phase == Phase::Cancelled,
            "result": self.result,
        })
    }
}

fn validate_action(raw: RawAction) -> Result<Action, String> {
    let args = raw.args.as_object();
    let args = args.ok_or_else(|| "Action arguments must be an object".to_owned())?;
    let string = |name: &str, max: usize| -> Result<String, String> {
        let value = args
            .get(name)
            .and_then(Value::as_str)
            .ok_or_else(|| format!("Missing {name}"))?;
        if value.trim().is_empty() || value.chars().count() > max {
            return Err(format!("{name} must contain 1 to {max} characters"));
        }
        Ok(value.to_owned())
    };
    let coordinate = |name: &str| -> Result<u16, String> {
        let value = args
            .get(name)
            .and_then(Value::as_f64)
            .ok_or_else(|| format!("Missing {name}"))?;
        if !(0.0..=1000.0).contains(&value) {
            return Err(format!("{name} must be between 0 and 1000"));
        }
        Ok(value.round() as u16)
    };
    match raw.name.as_str() {
        "click" => Ok(Action::Click {
            x: coordinate("x")?,
            y: coordinate("y")?,
            element: string("element", MAX_LABEL_CHARS)?,
        }),
        "type_text" => {
            let text = args
                .get("text")
                .and_then(Value::as_str)
                .ok_or_else(|| "Missing text".to_owned())?;
            if text.chars().count() > MAX_TEXT_CHARS {
                return Err(format!("Text must be at most {MAX_TEXT_CHARS} characters"));
            }
            Ok(Action::TypeText {
                x: coordinate("x")?,
                y: coordinate("y")?,
                element: string("element", MAX_LABEL_CHARS)?,
                text: text.to_owned(),
                press_enter: args
                    .get("press_enter")
                    .and_then(Value::as_bool)
                    .unwrap_or(false),
            })
        }
        "scroll" => {
            let direction = string("direction", 4)?;
            if !matches!(direction.as_str(), "up" | "down") {
                return Err("Scroll direction must be up or down".into());
            }
            Ok(Action::Scroll { direction })
        }
        "navigate" => {
            let url = string("url", MAX_URL_CHARS)?;
            if !valid_https_url(&url) {
                return Err("Only valid HTTPS URLs without credentials are supported".into());
            }
            Ok(Action::Navigate { url })
        }
        "go_back" => Ok(Action::GoBack),
        "wait" => {
            let seconds = match args.get("seconds") {
                Some(value) => value
                    .as_f64()
                    .ok_or_else(|| "Wait time must be a number".to_owned())?,
                None => 1.0,
            };
            if !(0.0..=5.0).contains(&seconds) {
                return Err("Wait time must be between 0 and 5 seconds".into());
            }
            Ok(Action::Wait { seconds })
        }
        "ask_user" => Ok(Action::AskUser {
            question: string("question", MAX_QUESTION_CHARS)?,
        }),
        "ask_choice" => {
            let question = string("question", MAX_QUESTION_CHARS)?;
            let options = args
                .get("options")
                .and_then(Value::as_array)
                .ok_or_else(|| "Missing options".to_owned())?;
            if !(2..=4).contains(&options.len()) {
                return Err("Provide between 2 and 4 choices".into());
            }
            let mut choices = Vec::with_capacity(options.len());
            for option in options {
                let text = option
                    .as_str()
                    .ok_or_else(|| "Choices must be text".to_owned())?;
                if text.trim().is_empty() || text.chars().count() > 120 {
                    return Err("Each choice must contain 1 to 120 characters".into());
                }
                if choices.iter().any(|item| item == text) {
                    return Err("Choices must be unique".into());
                }
                choices.push(text.to_owned());
            }
            Ok(Action::AskChoice {
                question,
                options: choices,
            })
        }
        "answer" => Ok(Action::Answer {
            content: string("content", MAX_ANSWER_CHARS)?,
        }),
        _ => Err("Unsupported action".into()),
    }
}

fn valid_https_url(raw: &str) -> bool {
    if raw.is_empty() || raw.len() > MAX_URL_CHARS || raw.trim() != raw {
        return false;
    }
    if raw
        .chars()
        .any(|ch| ch.is_control() || ch.is_whitespace() || ch == '\\')
    {
        return false;
    }
    let Some((scheme, rest)) = raw.split_once("://") else {
        return false;
    };
    if !scheme.eq_ignore_ascii_case("https") {
        return false;
    }
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    if authority.is_empty() || authority.contains('@') {
        return false;
    }
    let (host, port) = if let Some(ipv6) = authority.strip_prefix('[') {
        let Some(end) = ipv6.find(']') else {
            return false;
        };
        let literal = &ipv6[..end];
        if literal.parse::<std::net::Ipv6Addr>().is_err() {
            return false;
        }
        let suffix = &ipv6[end + 1..];
        if suffix.is_empty() {
            (literal, None)
        } else if let Some(value) = suffix.strip_prefix(':') {
            (literal, Some(value))
        } else {
            return false;
        }
    } else {
        let mut split = authority.split(':');
        let host = split.next().unwrap_or_default();
        let port = split.next();
        if split.next().is_some() {
            return false;
        }
        (host, port)
    };
    if host.is_empty() {
        return false;
    }
    if authority.starts_with('[') {
        // IPv6 literals are restricted above; the platform URL parser verifies their structure.
    } else {
        if host.starts_with('.') || host.ends_with('.') || host.contains("..") {
            return false;
        }
        if !host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        {
            return false;
        }
        if host
            .split('.')
            .any(|label| label.is_empty() || label.starts_with('-') || label.ends_with('-'))
        {
            return false;
        }
    }
    if let Some(port) = port {
        if port.is_empty() || !port.chars().all(|c| c.is_ascii_digit()) {
            return false;
        }
        if port.parse::<u32>().map_or(true, |value| value > 65_535) {
            return false;
        }
    }
    true
}

thread_local! {
    static CORE: RefCell<Core> = RefCell::new(Core::default());
    static OUTPUT: RefCell<Vec<u8>> = RefCell::new(Vec::with_capacity(4096));
}

/// Allocate an input buffer for `agent_process`. The caller must pass the same length to `agent_dealloc`.
#[no_mangle]
pub extern "C" fn agent_alloc(length: u32) -> u32 {
    if length == 0 {
        return 0;
    }
    let Ok(layout) = std::alloc::Layout::array::<u8>(length as usize) else {
        return 0;
    };
    unsafe { std::alloc::alloc(layout) as u32 }
}

/// Release a buffer previously returned by `agent_alloc`.
#[no_mangle]
pub extern "C" fn agent_dealloc(pointer: u32, length: u32) {
    if pointer == 0 || length == 0 {
        return;
    }
    if let Ok(layout) = std::alloc::Layout::array::<u8>(length as usize) {
        unsafe {
            std::alloc::dealloc(pointer as *mut u8, layout);
        }
    }
}

/// Read one JSON command, update the on-device state machine, and store a JSON response.
#[no_mangle]
pub extern "C" fn agent_process(pointer: u32, length: u32) -> u32 {
    let response = if pointer == 0 || length == 0 || length > 24 * 1024 {
        json!({ "ok": false, "error": "Empty command" })
    } else {
        let bytes = unsafe { std::slice::from_raw_parts(pointer as *const u8, length as usize) };
        match std::str::from_utf8(bytes)
            .ok()
            .and_then(|text| serde_json::from_str::<Command>(text).ok())
        {
            Some(command) => CORE.with(|core| core.borrow_mut().process(command)),
            None => json!({ "ok": false, "error": "Invalid command" }),
        }
    };
    OUTPUT.with(|output| {
        let mut output = output.borrow_mut();
        output.clear();
        if serde_json::to_writer(&mut *output, &response).is_err() {
            output.extend_from_slice(br#"{"ok":false,"error":"Could not encode response"}"#);
        }
        output.as_ptr() as u32
    })
}

#[no_mangle]
pub extern "C" fn agent_output_len() -> u32 {
    OUTPUT.with(|output| output.borrow().len() as u32)
}

#[cfg(test)]
fn parse_action(name: &str, args: Value) -> Result<Action, String> {
    validate_action(RawAction {
        name: name.to_owned(),
        args,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn start(core: &mut Core, max_steps: Option<u32>) -> u32 {
        let response = core.start("research the page", max_steps).unwrap();
        response["session"].as_u64().unwrap() as u32
    }

    fn raw(name: &str, args: Value) -> RawAction {
        RawAction {
            name: name.into(),
            args,
        }
    }

    #[test]
    fn only_credential_free_https_urls_are_accepted() {
        assert!(valid_https_url("https://example.com/a?q=1"));
        assert!(valid_https_url("HTTPS://[2001:db8::1]:443/page"));
        for value in [
            "http://example.com",
            "https://user:pass@example.com",
            "https://bad host",
            "https://example.com\\@evil.test",
            "https://[not-ipv6]/",
            "javascript:alert(1)",
        ] {
            assert!(!valid_https_url(value), "accepted {value}");
        }
    }

    #[test]
    fn proposed_click_waits_for_the_matching_approval_before_execution() {
        let mut core = Core::default();
        let session = start(&mut core, None);
        let proposal = core.process(Command::Submit {
            session,
            observed_url: "https://example.com/".into(),
            action: raw("click", json!({"x":500,"y":220,"element":"Search"})),
        });
        let request_id = proposal["request_id"].as_u64().unwrap();
        assert_eq!(proposal["phase"], "awaiting_approval");
        assert_eq!(proposal["requires_approval"], true);

        let stale = core.process(Command::Approve {
            session,
            request_id: request_id + 1,
            approved: true,
        });
        assert_eq!(stale["ok"], false);
        assert_eq!(core.phase, Phase::AwaitingApproval);

        let approved = core.process(Command::Approve {
            session,
            request_id,
            approved: true,
        });
        assert_eq!(approved["phase"], "executing");
        assert_eq!(approved["action"]["name"], "click");
    }

    #[test]
    fn cancellation_invalidates_an_action_waiting_for_approval() {
        let mut core = Core::default();
        let session = start(&mut core, None);
        let proposal = core
            .submit(
                session,
                "https://example.com/",
                raw("navigate", json!({"url":"https://example.org/"})),
            )
            .unwrap();
        let request_id = proposal["request_id"].as_u64().unwrap();
        let cancelled = core.cancel(session).unwrap();
        assert_eq!(cancelled["cancelled"], true);
        let late_approval = core.process(Command::Approve {
            session,
            request_id,
            approved: true,
        });
        assert_eq!(late_approval["ok"], false);
        assert_eq!(core.phase, Phase::Cancelled);
    }

    #[test]
    fn coordinates_text_and_choices_are_bounded() {
        assert!(parse_action("click", json!({"x":1001,"y":0,"element":"button"})).is_err());
        assert!(parse_action(
            "type_text",
            json!({"x":10,"y":10,"element":"field","text":"x".repeat(MAX_TEXT_CHARS + 1)})
        )
        .is_err());
        assert!(
            parse_action("ask_choice", json!({"question":"Pick","options":["A","A"]})).is_err()
        );
        assert!(parse_action("ask_choice", json!({"question":"Pick","options":["A","B"]})).is_ok());
        assert!(parse_action("wait", json!({"seconds":"later"})).is_err());
    }

    #[test]
    fn user_answers_must_match_the_question() {
        let mut core = Core::default();
        let session = start(&mut core, None);
        let proposal = core
            .submit(
                session,
                "https://example.com",
                raw(
                    "ask_choice",
                    json!({"question":"Which?","options":["A","B"]}),
                ),
            )
            .unwrap();
        let request_id = proposal["request_id"].as_u64().unwrap();
        let invalid = core.process(Command::Reply {
            session,
            request_id,
            value: "C".into(),
        });
        assert_eq!(invalid["ok"], false);
        assert_eq!(core.phase, Phase::AwaitingUser);
        let valid = core.process(Command::Reply {
            session,
            request_id,
            value: "B".into(),
        });
        assert_eq!(valid["result"], "The user chose: B");
        assert_eq!(core.phase, Phase::AwaitingModel);
    }

    #[test]
    fn completed_runs_cannot_execute_more_actions_and_restart_gets_a_new_session() {
        let mut core = Core::default();
        let first = start(&mut core, Some(1));
        let proposal = core
            .submit(
                first,
                "https://example.com",
                raw("scroll", json!({"direction":"down"})),
            )
            .unwrap();
        let request_id = proposal["request_id"].as_u64().unwrap();
        let finished = core.complete(first, request_id, true, "Scrolled").unwrap();
        assert_eq!(finished["phase"], "completed");
        let second = start(&mut core, None);
        assert_ne!(first, second);
        assert!(core.status(first).is_err());
    }
}
