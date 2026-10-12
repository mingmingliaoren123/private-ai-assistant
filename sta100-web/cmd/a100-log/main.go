package main

import (
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"sta100-web/internal/dailylog"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: a100-log {stream|path|cleanup} --dir DIRECTORY [--name NAME]")
		os.Exit(2)
	}
	mode := os.Args[1]
	flags := flag.NewFlagSet(mode, flag.ExitOnError)
	dir := flags.String("dir", "", "A100 logs directory")
	name := flags.String("name", "", "managed log name")
	flags.Parse(os.Args[2:])
	if *dir == "" {
		fmt.Fprintln(os.Stderr, "--dir is required")
		os.Exit(2)
	}
	var err error
	switch mode {
	case "stream":
		// The application remains systemd's main process. Drain its final
		// output when the whole group receives TERM; EOF ends this helper.
		signal.Ignore(syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP)
		err = dailylog.Stream(*dir, *name, os.Stdin, os.Stderr)
	case "path":
		var path string
		path, err = dailylog.Path(*dir, *name, time.Now())
		if err == nil {
			fmt.Println(path)
			if cleanupErr := dailylog.Cleanup(*dir, time.Now()); cleanupErr != nil {
				fmt.Fprintln(os.Stderr, "A100 log maintenance:", cleanupErr)
			}
		}
	case "cleanup":
		err = dailylog.Cleanup(*dir, time.Now())
	default:
		fmt.Fprintln(os.Stderr, "unknown logging command:", mode)
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "A100 logging:", err)
		os.Exit(1)
	}
}
