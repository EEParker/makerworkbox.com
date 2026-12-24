//! Whole-cell drawer layout, following GridFlock's balanced and staggered
//! split rules. Axis positions and edge allowances are measured in grid units.
use std::cell::RefCell;

#[derive(Clone, Copy)]
struct Axis {
    count: i32,
    bed: f64,
    start: f64,
    end: f64,
}
impl Axis {
    fn balanced(self) -> Vec<i32> {
        let mut slots = 1;
        let mut used = self.start;
        for _ in 1..self.count {
            if used + 1. > self.bed {
                slots += 1;
                used = 0.;
            }
            used += 1.;
        }
        if used + 1. + self.end > self.bed {
            slots += 1;
        }
        let width = (self.count as f64 + self.start + self.end) / slots as f64;
        let mut groups = vec![0; slots];
        for i in 0..self.count {
            // A center exactly on the boundary belongs to the earlier piece.
            let dest = ((i as f64 + 0.5 + self.start) / width).ceil() as usize - 1;
            groups[dest] += 1;
        }
        // The center rule can put the last full cell on a piece whose
        // outside border already consumes the remaining bed space.
        if groups.iter().enumerate().any(|(i, n)| {
            let before = if i == 0 { self.start } else { 0. };
            let after = if i + 1 == slots { self.end } else { 0. };
            *n as f64 + before + after > self.bed + 1e-9
        }) {
            return self.incremental(0);
        }
        groups
    }
    fn incremental(self, forced: i32) -> Vec<i32> {
        if self.count as f64 + self.start + self.end <= self.bed {
            return vec![self.count];
        }
        let mid = self.bed.floor() as i32;
        let mut first = if forced > 0 {
            forced.min(self.count)
        } else {
            ((self.bed - self.start).floor() as i32).clamp(0, self.count)
        };
        let mut last = (self.count - first) % mid;
        if last == 0 {
            last = mid
        }
        if last as f64 + self.end > self.bed && first > 0 {
            first -= 1;
        }
        let mut groups = vec![first];
        let mut left = self.count - first;
        while left > 0 {
            groups.push(left.min(mid));
            left -= mid;
        }
        if *groups.last().unwrap() as f64 + self.end > self.bed {
            groups.push(0);
        }
        groups
    }
    fn stagger(self, first: i32, second: i32) -> [Vec<i32>; 2] {
        let mut a = self.incremental(first);
        if second > 0 {
            return [a, self.incremental(second)];
        }
        if a.len() == 1 || self.bed < 2. {
            return [a.clone(), a];
        }
        if a.last() == Some(&1) && a[0] > 2 {
            a = self.incremental(a[0] - 1);
        }
        let mut best = a.clone();
        let mut score = i32::MAX;
        let mut limit = usize::MAX;
        for size in (1..a[0]).rev() {
            let b = self.incremental(size);
            if b.len() > limit {
                break;
            }
            limit = b.len();
            let ends = [(a[0], b[0]), (*a.last().unwrap(), *b.last().unwrap())];
            let cost = ends
                .iter()
                .map(|(x, y)| 20 * i32::from(*y == 1) - (x - y).abs())
                .sum();
            if cost <= score {
                best = b;
                score = cost;
            }
        }
        [a, best]
    }
}
thread_local! {static PLAN: RefCell<Vec<f64>>=const {RefCell::new(Vec::new())};}

// The first two doubles are low and high padding in mm, followed by cell
// counts. The JavaScript caller copies this slice before planning another axis.
#[no_mangle]
pub extern "C" fn plan_axis(
    size: f64,
    bed: f64,
    align: f64,
    manual: f64,
    lo: f64,
    hi: f64,
    separate: bool,
    method: u32,
    first: i32,
    second: i32,
) -> usize {
    let fixed = manual >= 0. && align != 0.5;
    let count = ((size - if fixed { manual } else { 0. }) / 42.).floor() as i32;
    if count < 1 || bed <= 42. {
        return 0;
    }
    let extra = size - 42. * count as f64;
    let low = if !fixed {
        extra * align
    } else if align == 0. {
        manual
    } else {
        extra - manual
    };
    let (start, end) = (low + lo, extra - low + hi);
    let axis = Axis {
        count,
        bed: bed / 42.,
        start: if separate { 0. } else { start / 42. },
        end: if separate { 0. } else { end / 42. },
    };
    let mut groups = match method {
        0 => axis.balanced(),
        1 => axis.incremental(first),
        _ => axis.stagger(first, second)[(method - 2) as usize].clone(),
    };
    if separate && start > 0. {
        groups.insert(0, 0);
    }
    if separate && end > 0. {
        groups.push(0);
    }
    PLAN.with(|out| {
        let mut data = out.borrow_mut();
        data.clear();
        data.extend([start, end]);
        data.extend(groups.into_iter().map(f64::from));
        data.len()
    })
}
#[no_mangle]
pub extern "C" fn axis_data() -> *const f64 {
    PLAN.with(|out| out.borrow().as_ptr())
}

#[test]
fn default_drawer() {
    let x = Axis {
        count: 13,
        bed: 316.5 / 42.,
        start: 14.75 / 42.,
        end: 14.75 / 42.,
    };
    let y = Axis {
        count: 8,
        bed: 276.5 / 42.,
        start: 0.,
        end: 28.5 / 42.,
    };
    assert_eq!(x.balanced(), [7, 6]);
    assert_eq!(y.stagger(0, 0), [vec![6, 2], vec![3, 5]]);
}
#[test]
fn include_border_in_bed_limit() {
    let x = Axis {
        count: 13,
        bed: 96.5 / 42.,
        start: 0.,
        end: 17. / 42.,
    };
    assert_eq!(x.balanced(), [2, 2, 2, 2, 2, 2, 1]);
}
#[test]
fn conserve_cells() {
    for count in 1..=21 {
        for bed in [1.1, 2.2, 5.4, 11.8] {
            let axis = Axis {
                count,
                bed,
                start: 0.3,
                end: 0.6,
            };
            for plan in [axis.balanced(), axis.incremental(0)]
                .into_iter()
                .chain(axis.stagger(0, 0))
            {
                assert_eq!(plan.iter().sum::<i32>(), count);
                assert!(plan.iter().all(|n| *n >= 0));
            }
        }
    }
}
