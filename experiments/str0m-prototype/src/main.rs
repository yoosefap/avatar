use str0m::{Rtc,Output};
fn main(){
 let mut rtc=Rtc::new(std::time::Instant::now());
 assert!(matches!(rtc.poll_output(),Ok(Output::Timeout(_))));
 println!("initial driver deadline obtained");
}
