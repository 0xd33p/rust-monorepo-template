use std::env;
use std::process::ExitCode;

use template_core::greet;

fn main() -> ExitCode {
    let mut args = env::args().skip(1);
    let name = args.next().unwrap_or_else(|| "world".to_owned());

    if args.next().is_some() {
        eprintln!("usage: template-cli [name]");
        return ExitCode::from(2);
    }

    println!("{}", greet(&name));
    ExitCode::SUCCESS
}
