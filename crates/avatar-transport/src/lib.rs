#[cfg(feature = "legacy")]
mod legacy;
#[cfg(feature = "legacy")]
mod route;
#[cfg(feature = "rtc020")]
pub mod rtc020;
#[cfg(feature = "legacy")]
pub use legacy::*;
#[cfg(feature = "legacy")]
pub use route::Route;
