package dailylog

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const DirectoryBudgetBytes int64 = 512 * 1024 * 1024
const DirectoryTargetBytes int64 = 448 * 1024 * 1024

type budgetFile struct {
	path, service, date string
	info                os.FileInfo
	protected           bool
}

// Inspect only known service directories and strict filenames. No traversal
// into workspaces, attachments, task records or symlinked directories.
func enforceBudget(dir string, now time.Time, budget, target int64) error {
	locations := []string{dir, filepath.Join(dir, "openclaw")}
	for name := range names {
		locations = append(locations, serviceDir(dir, name))
	}
	var files []budgetFile
	var total int64
	var errs []error
	newest := map[string]int{}
	for _, location := range locations {
		info, err := os.Lstat(location)
		if os.IsNotExist(err) {
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			continue
		}
		entries, err := os.ReadDir(location)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		for _, entry := range entries {
			if !entry.Type().IsRegular() {
				continue
			}
			name := entry.Name()
			service, date, volume := "", "", ""
			if match := datedLog.FindStringSubmatch(name); match != nil {
				service, date, volume = match[1], match[3], match[4]
				if location != dir && filepath.Base(location) != service {
					continue
				}
			} else if match := nativeLog.FindStringSubmatch(name); match != nil && location == filepath.Join(dir, "openclaw") {
				service, date, volume = "openclaw", match[1], match[2]
			} else {
				continue
			}
			if _, err := time.ParseInLocation("2006-01-02", date, now.Location()); err != nil {
				continue
			}
			info, err := entry.Info()
			if err != nil {
				continue
			}
			file := budgetFile{path: filepath.Join(location, name), service: service, date: date, info: info,
				protected: date > now.Format("2006-01-02") || date == now.Format("2006-01-02") && volume == "" && !strings.Contains(name, "-legacy-")}
			total += info.Size()
			files = append(files, file)
			index := len(files) - 1
			if !file.protected {
				if old, ok := newest[service]; !ok || older(files[old], file) {
					newest[service] = index
				}
			}
		}
	}
	if total <= budget {
		return errors.Join(errs...)
	}
	// Preserve at least the newest closed volume of each service for diagnosis.
	for _, index := range newest {
		files[index].protected = true
	}
	sort.Slice(files, func(i, j int) bool { return older(files[i], files[j]) })
	for _, file := range files {
		if total <= target {
			break
		}
		if file.protected {
			continue
		}
		current, err := os.Lstat(file.path)
		if os.IsNotExist(err) {
			total -= file.info.Size()
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		// A peer may rotate a native numbered volume during this scan.
		if !current.Mode().IsRegular() || !os.SameFile(current, file.info) || current.Size() != file.info.Size() {
			continue
		}
		if err := os.Remove(file.path); err != nil && !os.IsNotExist(err) {
			errs = append(errs, err)
		} else {
			total -= file.info.Size()
		}
	}
	if total > budget {
		errs = append(errs, fmt.Errorf("managed logs exceed capacity budget; active and recent volumes preserved"))
	}
	return errors.Join(errs...)
}

func older(a, b budgetFile) bool {
	if a.date != b.date {
		return a.date < b.date
	}
	if !a.info.ModTime().Equal(b.info.ModTime()) {
		return a.info.ModTime().Before(b.info.ModTime())
	}
	return a.path < b.path
}
